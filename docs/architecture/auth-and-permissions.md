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
