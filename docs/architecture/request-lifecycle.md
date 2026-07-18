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
