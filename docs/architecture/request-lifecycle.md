# Request Lifecycle

Request: View the lock dashboard as an operator
1. `src/app/api/locks/route.ts` — `GET()` receives the request and reads `includeReleased` from the query string.
2. `src/lib/http/routeContext.ts` — `createRouteContext()` resolves the session and checks `locks:read`.
3. `src/lib/validation/lockSchemas.ts` — `listLocksQuerySchema.parse()` normalizes `includeReleased`.
4. `src/services/dashboardService.ts` — `getDashboard()` builds the response read model.
5. `src/services/lockService.ts` — `listLocks()` expires overdue active locks before returning the current set.
6. `src/repositories/lockRepository.ts` — `list()` returns the persisted lock rows from the shared store.
7. `src/repositories/lockAuditRepository.ts` — `listRecent()` returns the timeline events.
8. Returns `200` with `{ actor, locks, events, summary, availableActors }`

Request: Acquire a new optimistic lock from the dashboard
1. `src/components/dashboard/LockDashboard.tsx` — clicking "Acquire lock" calls `acquireMutation.mutate(acquireForm)`.
2. `src/hooks/useLockActions.ts` — `acquireMutation` sends `POST /api/locks`.
3. `src/app/api/locks/route.ts` — `POST()` creates route context and parses the JSON body with `acquireLockSchema`.
4. `src/lib/http/routeContext.ts` — `createRouteContext()` verifies the actor has `locks:write`.
5. `src/lib/validation/lockSchemas.ts` — `acquireLockSchema.parse()` enforces scope, mode, fallback, and lease bounds.
6. `src/services/lockService.ts` — `acquireLock()` computes `scopeKey`, expires old locks, and chooses optimistic or pessimistic acquisition.
7. `src/repositories/lockRepository.ts` — `acquireOptimistically()` runs the compare-and-swap inside `mutateScope()`.
8. `src/repositories/lockAuditRepository.ts` — `create()` writes `LOCK_ACQUIRED` or `LOCK_CONFLICT`.
9. Returns `201` with `{ ok: true, lock }` on success or `409` with `{ ok: false, failure }` on conflict

Request: Release a lock owned by another operator and get rejected
1. `src/components/dashboard/LocksTable.tsx` — an operator clicks Release on a lock they do not own.
2. `src/hooks/useLockActions.ts` — `releaseMutation` sends `POST /api/locks/[lockId]/release`.
3. `src/app/api/locks/[lockId]/release/route.ts` — `POST()` authenticates, validates `lockId`, and parses `reason`.
4. `src/lib/http/routeContext.ts` — `createRouteContext()` confirms the actor has `locks:write`, so the request can attempt the action.
5. `src/lib/validation/lockSchemas.ts` — `lockIdParamsSchema.parse()` and `releaseLockSchema.parse()` validate the request boundary.
6. `src/services/lockService.ts` — `releaseLock()` loads the lock and rejects because the caller is neither the owner nor an admin.
7. `src/lib/http/lockApiResponse.ts` — `statusForLockFailure()` maps `LOCK_NOT_OWNER` to HTTP 403.
8. Returns `403` with `{ ok: false, failure: { code: "LOCK_NOT_OWNER", ... } }`

Request: Viewer tries to run the simulator and gets rejected before service logic
1. `src/app/api/simulations/route.ts` — `POST()` receives the request.
2. `src/lib/http/routeContext.ts` — `createRouteContext()` resolves session and calls `assertPermission()` with `locks:simulate`.
3. `src/lib/auth/permissions.ts` — `assertPermission()` throws `AuthorizationError` for the `VIEWER` role.
4. `src/lib/http/routeContext.ts` — `errorToResponse()` converts the error into an HTTP response.
5. Returns `403` with `{ message }`

---

## Line-referenced versions of the traces above

The four traces above name files and functions. The versions below add the exact lines and two things the short traces leave out: side effects that happen on "read" paths, and what the browser actually receives.

### Dashboard read (`GET /api/locks?includeReleased=false`)

| Step | Location | What happens |
| --- | --- | --- |
| 1 | `src/hooks/useLockDashboard.ts:29-37` | React Query key `["locks-dashboard", actorId, includeReleased]`; URL built at `:34`. |
| 2 | `src/lib/http/apiClient.ts:27-34` | `fetch` with `x-demo-user-id: actorId` (`:31`). |
| 3 | `src/app/api/locks/route.ts:20` | `createRouteContext(request, "locks:read")`. |
| 4 | `src/app/api/locks/route.ts:22-24` | `listLocksQuerySchema.parse(...)`; the schema maps the string `"true"` to `true` and everything else (including absence) to `false` (`src/lib/validation/lockSchemas.ts:37-42`). |
| 5 | `src/services/dashboardService.ts:26-27` | `now` captured, then `lockService.listLocks(includeReleased)`. |
| 6 | `src/services/lockService.ts:33-34` | **Write side effect:** `expireActiveLocks(new Date())`. |
| 7 | `src/repositories/lockRepository.ts:84-100` | Every `ACTIVE` row with `leaseExpiresAt <= now` is saved as `EXPIRED` with `version + 1`. |
| 8 | `src/services/lockService.ts:243-253` | One `LOCK_EXPIRED` audit event per expired row, attributed to the lock owner. |
| 9 | `src/services/lockService.ts:36-37` | Filter out `RELEASED` unless requested. `EXPIRED` rows are always returned. |
| 10 | `src/services/dashboardService.ts:28-37` | Newest 24 audit events; summary counts computed with the `now` from step 5. |
| 11 | `src/services/dashboardService.ts:44` | `availableActors` — the full user list, returned to every caller including viewers. |
| 12 | `src/app/api/locks/route.ts:27` | `200` JSON. |

Because of steps 6-8, a `GET` is the main thing that moves leases from `ACTIVE` to `EXPIRED`. Two dashboards polling the same server will race to write the `LOCK_EXPIRED` event, but only one wins: the second call sees the row already `EXPIRED` and skips it (`src/repositories/lockRepository.ts:88`).

### Acquire (`POST /api/locks`)

| Step | Location | What happens |
| --- | --- | --- |
| 1 | `src/components/dashboard/LockDashboard.tsx:255` | `acquireMutation.mutate(acquireForm)`; default form is `RESOURCE:invoice-0042`, `OPTIMISTIC`, 30 s, `QUEUE` (`:22-29`). |
| 2 | `src/hooks/useLockActions.ts:34-41` | `POST /api/locks`; `onSuccess` invalidates the dashboard query (`:28-32`). |
| 3 | `src/app/api/locks/route.ts:35` | Auth: `locks:write`. Viewer → 403 here. |
| 4 | `src/app/api/locks/route.ts:37` | `acquireLockSchema.parse(await request.json())` (`src/lib/validation/lockSchemas.ts:18-25`). A bad payload throws `ZodError` → **500** (see "Failure statuses" below). |
| 5 | `src/services/lockService.ts:41-42` | `now` captured, lazy expiry. |
| 6 | `src/services/lockService.ts:44-45` | `scopeKey` built and current row read **outside** the serialized section. |
| 7 | `src/services/lockService.ts:47-49` | Pre-check: if the row is `ACTIVE`, return `LOCK_HELD` immediately. No audit write, no contention bump. |
| 8 | `src/services/lockService.ts:51` | `leaseExpiresAt = now + leaseDurationSeconds`. |
| 9 | `src/services/lockService.ts:52-73` | Branch on mode. Optimistic passes `existing?.version ?? 0` as the expected version (`:54`). |
| 10 | `src/repositories/lockRepository.ts:54` / `:73` | `mutateScope()` → `store.runSerialized(scopeKey, ...)` (`src/lib/db/mockStore.ts:64-84`). |
| 11 | `src/repositories/lockRepository.ts:55-66` | Optimistic: re-read, compare version (`:58`), re-check `ACTIVE` (`:62`), then upsert. Pessimistic (`:74-80`): re-read, re-check `ACTIVE`, upsert. |
| 12 | `src/repositories/lockRepository.ts:102-128` | New `ownerToken`, `version + 1`, same `id` if the row existed. |
| 13 | `src/services/lockService.ts:75-107` | On in-section failure: contention bump, `LOCK_CONFLICT` event, `LOCK_VERSION_CONFLICT` or `LOCK_HELD` failure. |
| 14 | `src/services/lockService.ts:109-121` | On success: `LOCK_ACQUIRED` event, `{ ok: true, lock }`. |
| 15 | `src/app/api/locks/route.ts:40-44` | Failure → `statusForLockFailure()` (`src/lib/http/lockApiResponse.ts:14-29`), success → `201`. |

The difference between optimistic and pessimistic in this code is narrower than the names suggest. Both modes go through the same `runSerialized` gate and both refuse an `ACTIVE` row. The only extra behaviour in optimistic mode is the version comparison at `src/repositories/lockRepository.ts:58`, which can only fail if the row changed between step 6 and step 11 — that is, if two acquires interleave inside one microtask drain (scratch check C3). Neither mode holds anything for longer than the lease: "pessimistic" here means "checked under the scope gate", not "a held database row lock".

### Renew (`POST /api/locks/[lockId]/renew`)

| Step | Location | What happens |
| --- | --- | --- |
| 1 | `src/components/dashboard/LockDashboard.tsx:267` | Always renews for 30 seconds. |
| 2 | `src/app/api/locks/[lockId]/renew/route.ts:22-25` | Auth `locks:write`, `lockIdParamsSchema` (`:23`), `renewLockSchema` (`:25`). |
| 3 | `src/services/lockService.ts:125-127` | `now`, lazy expiry, load by id. |
| 4 | `src/services/lockService.ts:129-137` | `LOCK_NOT_FOUND` → 404. |
| 5 | `src/services/lockService.ts:139-148` | Owner or ADMIN, else `LOCK_NOT_OWNER` → 403. |
| 6 | `src/services/lockService.ts:150-158` | `canRenew` — `EXPIRED` maps to `LOCK_EXPIRED`, `RELEASED` to `INVALID_TRANSITION`, both 409. |
| 7 | `src/services/lockService.ts:160-165` | New expiry is `now + leaseDurationSeconds` — it **replaces** rather than extends the old expiry, so renewing with a shorter duration shortens the lease. |
| 8 | `src/services/lockService.ts:167-177` | `LOCK_RENEWED` event; `200`. |

Note the order in step 3: expiry runs before the ownership check, so a non-owner's renew attempt on an overdue lock still flips it to `EXPIRED` and writes an audit event before returning 403.

### Release (`POST /api/locks/[lockId]/release`)

Identical shape to renew (`src/services/lockService.ts:180-238`), with three differences: the admin flag is captured explicitly (`:195`) and recorded in the audit metadata (`:233`); the state becomes `RELEASED` with `lastReleasedAt` (`:218-224`); and the request body must carry a 5-140 character `reason` (`src/lib/validation/lockSchemas.ts:28-31`). The dashboard always sends `"Released from dashboard."` (`src/components/dashboard/LockDashboard.tsx:268`).

### Simulation (`POST /api/simulations`)

| Step | Location | What happens |
| --- | --- | --- |
| 1 | `src/app/api/simulations/route.ts:18-21` | Auth `locks:simulate`, parse `runSimulationSchema` (`src/lib/validation/simulationSchemas.ts:14-23`), run. |
| 2 | `src/services/simulationService.ts:31` | Actors = non-viewers in store order: Alex (ADMIN), Olivia, Pavel, Nina. |
| 3 | `src/services/simulationService.ts:33-35` | `requestCount` attempts; actor `index % actors.length`. |
| 4 | `src/services/simulationService.ts:40` | `await sleep(index * 30)` — staggered start. |
| 5 | `src/services/simulationService.ts:42-52` | `acquireLock()` as the actor, `fallbackAction: "RETRY"`. |
| 6 | `src/services/simulationService.ts:54-64` | Failure → `FALLBACK`. No retry happens despite `"RETRY"`. |
| 7 | `src/services/simulationService.ts:66-74` | Winner holds `holdDurationMs`, then releases. The release result is **discarded**. |
| 8 | `src/services/simulationService.ts:76-84` | Reported as `RELEASED` regardless of whether step 7 succeeded. |
| 9 | `src/services/simulationService.ts:92-93` | Attempts sorted by `finishedAt`; `finalLocks` via `listLocks(true)`. |
| 10 | `src/app/api/simulations/route.ts:22` | `201`. |

See `docs/learning/flow-traces.md` for the measured timeline of the default run.

## Failure statuses: what the server sends vs. what the user sees

| Situation | Server status and body | Source | What `LockDashboard` shows |
| --- | --- | --- | --- |
| Unknown actor id | 401 `{ message }` | `src/lib/auth/session.ts:32-34` | the message |
| Missing permission | 403 `{ message }` | `src/lib/auth/permissions.ts:39-41` | the message |
| Lock held / version conflict / expired / invalid transition | 409 `{ ok: false, failure }` | `src/lib/http/lockApiResponse.ts:20-25` | "Request failed." |
| Not owner | 403 `{ ok: false, failure }` | `src/lib/http/lockApiResponse.ts:18-19` | "Request failed." |
| Not found | 404 `{ ok: false, failure }` | `src/lib/http/lockApiResponse.ts:16-17` | "Request failed." |
| Zod validation failure or malformed JSON | 500 `{ message: "Unexpected server error." }` | `src/lib/http/routeContext.ts:40` | "Unexpected server error." |

The "Request failed." rows come from `src/lib/http/apiClient.ts:38-40`, which reads `payload.message` and finds nothing because lock failures nest their message under `failure.message`. The 500 row exists because `errorToResponse()` (`src/lib/http/routeContext.ts:31-41`) has no `ZodError` branch; the comment at `src/app/api/locks/route.ts:36` promising 400s is not backed by code. The validation test (`src/lib/validation/__tests__/lockSchemas.test.ts`) calls `safeParse` directly, so it cannot catch this.

## Debugging scenarios

**"Recent conflicts stays at 0 even though the simulator showed three fallbacks."** Expected with the current code. The simulator's losers are rejected at the pre-check (`src/services/lockService.ts:47-49`), which writes no `LOCK_CONFLICT` event. Confirm by toggling "Show released locks" and reading the row: `contentionCount` is also 0. Fix direction is in `docs/architecture/domain-model.md` exercises.

**"I clicked Renew on someone else's lock and only got 'Request failed.'"** The server returned 403 `LOCK_NOT_OWNER` (`src/services/lockService.ts:139-148`), the UI enabled the button anyway (`src/components/dashboard/LocksTable.tsx:83`), and `apiClient` dropped the reason (`src/lib/http/apiClient.ts:39`). Open the browser network tab to see the real `failure.code`.

**"The seeded inventory lock disappeared from the Active count."** It expires 45 seconds after server start (`src/lib/db/mockData.ts:16`, `:71`) and the next `GET` flips it (step 6 of the dashboard read). Restarting the dev server resets the 45-second window; `resetForTests()` does not.

**"A typo in the acquire form produced a 500."** Zod rejected the payload and `errorToResponse()` has no branch for it. Look for `"Unexpected server error."` in the response body; the server log will show the `ZodError` only if you add logging, because `errorToResponse()` does not log.
