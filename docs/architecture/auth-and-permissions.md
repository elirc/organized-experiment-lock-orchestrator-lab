# Auth And Permissions

Auth is demo-auth, but the enforcement pattern is production-shaped.

Session resolution:

- Session is resolved in `src/lib/auth/session.ts` by `resolveSession()` near the top third of the file.
- The route helper in `src/lib/http/routeContext.ts` calls `resolveSession()` immediately inside `createRouteContext()`, before parsing request bodies.
- The acting user comes from the `x-demo-user-id` header, but role and permission data come from `src/repositories/userRepository.ts`, not from the client.

Permission mapping:

- Role-to-permission mapping lives in `src/lib/auth/permissions.ts` in the `rolePermissions` object near the top of the file.
- `assertPermission()` in the same file is the reusable guard. Routes do not invent their own rules.
- `ADMIN` gets `locks:read`, `locks:write`, `locks:force_release`, and `locks:simulate`.
- `OPERATOR` gets `locks:read`, `locks:write`, and `locks:simulate`.
- `VIEWER` gets only `locks:read`.

Where authorization is enforced:

- `src/app/api/locks/route.ts`
  `GET()` calls `createRouteContext(request, "locks:read")` before `DashboardService.getDashboard()`.
- `src/app/api/locks/route.ts`
  `POST()` calls `createRouteContext(request, "locks:write")` before `acquireLockSchema.parse()` and `LockService.acquireLock()`.
- `src/app/api/locks/[lockId]/renew/route.ts`
  `POST()` calls `createRouteContext(request, "locks:write")` before `LockService.renewLock()`.
- `src/app/api/locks/[lockId]/release/route.ts`
  `POST()` calls `createRouteContext(request, "locks:write")` before `LockService.releaseLock()`.
- `src/app/api/simulations/route.ts`
  `POST()` calls `createRouteContext(request, "locks:simulate")`, which is why the viewer test in `src/app/api/simulations/__tests__/route.test.ts` gets a 403.

Ownership checks beyond role checks:

- Role checks happen in `src/lib/auth/permissions.ts`.
- Lock ownership checks happen deeper in `src/services/lockService.ts`.
- `renewLock()` rejects callers who are neither the owner nor an admin.
- `releaseLock()` allows admin override, but only after checking the current owner in the service layer.
- This matters because route-level permission checks answer "can this role attempt the action?" while service-level checks answer "can this actor touch this specific lock?"
- Correction: the admin override is **not** expressed through the `locks:force_release` permission. Both `renewLock()` and `releaseLock()` compare the raw role string (`session.user.role !== "ADMIN"` at `src/services/lockService.ts:139`, `session.user.role === "ADMIN"` at `src/services/lockService.ts:195`). `locks:force_release` is granted in `src/lib/auth/permissions.ts:15` and checked nowhere. Removing it from the `ADMIN` list today would change nothing; adding it to `OPERATOR` would also change nothing. That is exactly the "role checks drift away from the permission map" problem the file header of `src/lib/auth/permissions.ts:8-9` warns about.

Why the checks are split this way:

- A junior engineer often stops at route-level role checks and misses resource ownership.
- A mid-level engineer notices that `LockService.releaseLock()` still has to validate lock ownership, because the route only knows the caller role, not the current lock owner.
- A senior engineer worries about drift between route authorization and resource-level authorization, which is why both are explicit and reviewable here.

Multi-tenancy:

- Multi-tenancy is not included.
- This app is modeled as a single internal operations console, so role and ownership boundaries are enough for the current requirements.
- To add multi-tenancy later:
  Add `tenantId` to `User`, `LockRecord`, and `LockAuditEvent` in `prisma/schema.prisma`.
- To add multi-tenancy later:
  Resolve `tenantId` in `src/lib/auth/session.ts` and include it in `Session` in `src/domain/locks/types.ts`.
- To add multi-tenancy later:
  Require `tenantId` in repository method signatures in `src/repositories/lockRepository.ts` and `src/repositories/lockAuditRepository.ts`.
- To add multi-tenancy later:
  Scope every query in those repositories by `tenantId` before the result reaches `src/services/lockService.ts`.
- Note for whoever does this: the in-memory store indexes locks by `scopeKey` alone (`src/lib/db/mockStore.ts:18`, `:51`) and `scopeKey` is `${scopeType}:${scopeId}` (`src/domain/locks/types.ts:156-158`). Two tenants locking `RESOURCE:invoice-0042` would collide on the same row until `tenantId` becomes part of the key, and the Prisma `@unique` on `scopeKey` (`prisma/schema.prisma:55`) would have to become a compound unique.

## Line-level map of the auth path

Every protected request walks this exact path. Line numbers are from the current source.

1. `src/lib/http/routeContext.ts:20-29` — `createRouteContext(request, permission?)`.
2. `src/lib/http/routeContext.ts:21` — calls `resolveSession(request)`.
3. `src/lib/auth/session.ts:28` — `request.headers.get("x-demo-user-id") ?? DEFAULT_ACTOR_ID`. `DEFAULT_ACTOR_ID` is `"user_ops_olivia"` (`src/lib/auth/session.ts:16`).
4. `src/lib/auth/session.ts:29` — looks the id up through `UserRepository.getById()` (`src/repositories/userRepository.ts:20-23`), which reads the singleton store.
5. `src/lib/auth/session.ts:32-34` — unknown id throws `AuthenticationError` (status 401).
6. `src/lib/auth/session.ts:36-39` — returns `{ user, permissions: permissionsForRole(user.role) }`.
7. `src/lib/http/routeContext.ts:23-26` — if the route passed a permission, `assertPermission(session.user.role, permission)` (`src/lib/auth/permissions.ts:37-42`) throws `AuthorizationError` (status 403) when the role lacks it.
8. Any thrown error is converted by `errorToResponse()` (`src/lib/http/routeContext.ts:31-41`).

Note what step 7 checks: the **role**, re-derived from the user record. The `permissions` array computed in step 6 is carried on the session but `assertPermission` ignores it and recomputes from the role. That is harmless today (they are the same data) but it means the `permissions` array on `Session` is decorative on the server side. It matters in one place: the simulation copies the caller's `permissions` onto other users' sessions (see below), and nothing reads them.

## What this demo auth does NOT protect against

These are true statements about the code, not hypotheticals. They are acceptable in a local learning lab; each would be a vulnerability if the pattern were copied into production unchanged.

### 1. Anyone can be anyone, including the admin

The only identity input is the `x-demo-user-id` header (`src/lib/auth/session.ts:28`). There is no secret, signature, cookie, or token. A `curl` with `-H "x-demo-user-id: user_admin_alex"` is the admin. The SENIOR NOTE at `src/lib/auth/session.ts:31` is accurate about what it promises ("the header only selects a demo actor ID; role and permission data must always be resolved server-side"): the client cannot invent a *role*, but it can pick any *user* who already has the role it wants. Since `GET /api/session` returns the full user list to anyone (`src/app/api/session/route.ts:17-20`, no permission argument), finding the admin's id takes one request.

### 2. No header means "operator", not "anonymous"

When the header is absent, `resolveSession()` falls back to `user_ops_olivia` (`src/lib/auth/session.ts:16`, `:28`), who has `locks:write` and `locks:simulate`. So an unauthenticated request to `POST /api/locks` or `POST /api/simulations` succeeds. The `AuthenticationError` path (`src/lib/auth/session.ts:32-34`) only fires for an id that is present but unknown. The test suite never exercises the missing-header case.

### 3. The simulation impersonates other users

`SimulationService.run()` picks actors with `listOperators()` (`src/services/simulationService.ts:31`), which returns every non-viewer — including the admin (`src/repositories/userRepository.ts:25-27`). It then calls `acquireLock()` and `releaseLock()` with `{ user: actor, permissions: session.permissions }` (`src/services/simulationService.ts:43`, `:69`). Consequences:

- An operator who runs a simulation causes audit events whose `actorUserId` is `user_admin_alex` (actor index 0, verified by scratch check C11 in `docs/learning/guided-reading-path.md`).
- The service-level ownership checks see the *impersonated* user, so they pass for the simulated release by construction.
- The real caller is recorded nowhere. `LOCK_SIMULATION` exists in `AuditEventType` (`src/domain/locks/types.ts:29`) but is never written.

The route-level `locks:simulate` gate (`src/app/api/simulations/route.ts:18`) is the only thing standing between a caller and "act as the admin for a few hundred milliseconds".

### 4. Renew is enabled in the UI for locks you do not own

`LocksTable` computes two booleans: `canMutate = currentRole !== "VIEWER"` and `canReleaseLock = canMutate && (owner || ADMIN)` (`src/components/dashboard/LocksTable.tsx:49-50`). The Release button uses `canReleaseLock` (`:91`), but the Renew button uses only `canMutate` (`:83`). An operator sees an enabled "Renew lease" button on another operator's lock, clicks it, and gets a 403 from `renewLock()` (`src/services/lockService.ts:139-148`) — which the dashboard then displays as the generic "Request failed." (see `docs/architecture/README.md`, "The browser never sees the structured failure"). The server is correct; the UI affordance is not.

### 5. `ownerDisplayName` is not a display name

Both `LOCK_NOT_OWNER` failures and `conflictResponse()` put `lock.ownerUserId` into the field named `ownerDisplayName` (`src/services/lockService.ts:145`, `:203`, `:266`). Clients that render it will show `user_ops_nina`, not "Nina Operator". Small, but it is the kind of naming drift that later causes someone to put PII in a field they believed was an opaque id (or vice versa).

## Permission matrix as actually enforced

Read from the route files and service checks, not from the intent:

| Action | Route gate | Service gate | VIEWER | OPERATOR | ADMIN |
| --- | --- | --- | --- | --- | --- |
| `GET /api/session` | none (`src/app/api/session/route.ts:17`) | — | yes | yes | yes |
| `GET /api/locks` | `locks:read` (`src/app/api/locks/route.ts:20`) | — | yes | yes | yes |
| `POST /api/locks` (acquire) | `locks:write` (`src/app/api/locks/route.ts:35`) | none — any writer can acquire any free scope | 403 | yes | yes |
| Renew own lock | `locks:write` (`.../renew/route.ts:22`) | owner or ADMIN (`src/services/lockService.ts:139`) | 403 | yes | yes |
| Renew someone else's lock | `locks:write` | owner or ADMIN | 403 | 403 `LOCK_NOT_OWNER` | **yes** |
| Release someone else's lock | `locks:write` (`.../release/route.ts:22`) | owner or ADMIN (`src/services/lockService.ts:197`) | 403 | 403 `LOCK_NOT_OWNER` | yes |
| `POST /api/simulations` | `locks:simulate` (`src/app/api/simulations/route.ts:18`) | none | 403 | yes | yes |
| Expire stale locks | no route exists; happens as a side effect of every service call | — | via `GET /api/locks` | yes | yes |

Two cells deserve attention. First, admin *renew* of another user's lock is allowed (`src/services/lockService.ts:139`) and is not flagged in the audit metadata the way release is (`adminOverride` is only recorded at `src/services/lockService.ts:233`). An admin can silently keep someone else's lease alive. Second, a VIEWER can still cause writes: loading the dashboard runs `expireActiveLocks()` (`src/services/dashboardService.ts:27` → `src/services/lockService.ts:34`), which mutates rows and appends `LOCK_EXPIRED` events with `actorUserId` set to the *lock owner* (`src/services/lockService.ts:246`), not the viewer who triggered it.

## Exercises

**Goal:** Make the missing-header behaviour explicit. **Check:** Add a route test next to `src/app/api/simulations/__tests__/route.test.ts` that sends no `x-demo-user-id` header to `POST /api/simulations` and asserts the status. With the current code the honest assertion is `201`, not `401`; write it that way first, then decide whether to change `src/lib/auth/session.ts:28`.

**Goal:** Wire `locks:force_release` into the override. **Check:** Replace the two role comparisons at `src/services/lockService.ts:139` and `:195` with `session.permissions.includes("locks:force_release")`, then remove `locks:force_release` from `ADMIN` in `src/lib/auth/permissions.ts:15` and confirm `lockOwnershipIsolation.test.ts` still passes while an admin release now fails.

**Goal:** Close the Renew affordance gap. **Check:** In `src/components/dashboard/LocksTable.tsx:83`, use the same owner-or-admin rule as `:50`, then switch to Olivia in the dashboard and confirm Nina's seeded lock shows both buttons disabled.

**Goal:** Attribute simulations to the caller. **Check:** Emit one `LOCK_SIMULATION` event with `actorUserId: session.user.id` at the end of `SimulationService.run()` (`src/services/simulationService.ts:88`), then run a simulation as Olivia and confirm the timeline shows her, not only Alex.
