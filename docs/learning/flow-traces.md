# Flow Traces

## Flow: Dashboard read model load
1. `src/app/page.tsx` — renders `LockDashboard`.
2. `src/components/dashboard/LockDashboard.tsx` — calls `useSession()` and `useLockDashboard()`.
3. `src/hooks/useLockDashboard.ts` — `useLockDashboard()` issues `GET /api/locks?includeReleased=...`.
4. `src/app/api/locks/route.ts` — `GET()` handler starts the server path.
5. `src/lib/http/routeContext.ts` — `createRouteContext()` resolves session and checks `locks:read`.
6. `src/lib/validation/lockSchemas.ts` — `listLocksQuerySchema.parse()` normalizes the query.
7. `src/services/dashboardService.ts` — `getDashboard()` assembles the dashboard payload.
8. `src/services/lockService.ts` — `listLocks()` calls `expireActiveLocks()` first.
9. `src/repositories/lockRepository.ts` — `expireLocks()` and `list()` produce the lock set.
10. `src/repositories/lockAuditRepository.ts` — `listRecent()` returns audit entries.
11. Returns dashboard JSON to `useLockDashboard()`.

## Flow: Acquire optimistic lock from the form
1. `src/components/dashboard/LockDashboard.tsx` — click handler calls `acquireMutation.mutate(acquireForm)`.
2. `src/hooks/useLockActions.ts` — `acquireMutation` sends `POST /api/locks`.
3. `src/app/api/locks/route.ts` — `POST()` creates route context.
4. `src/lib/http/routeContext.ts` — `createRouteContext()` verifies `locks:write`.
5. `src/lib/validation/lockSchemas.ts` — `acquireLockSchema.parse()` validates the JSON body.
6. `src/services/lockService.ts` — `acquireLock()` computes `scopeKey` and chooses optimistic mode.
7. `src/repositories/lockRepository.ts` — `acquireOptimistically()` runs the version check inside `mutateScope()`.
8. `src/repositories/lockAuditRepository.ts` — `create()` records `LOCK_ACQUIRED` or `LOCK_CONFLICT`.
9. `src/hooks/useLockActions.ts` — `onSuccess` invalidates `["locks-dashboard", actorId, includeReleased]`.
10. `src/hooks/useLockDashboard.ts` — the query refetches the new read model.

## Flow: Permission rejection on simulator
1. `src/components/dashboard/LockDashboard.tsx` — a viewer clicks the simulation button.
2. `src/hooks/useLockActions.ts` — `simulationMutation` sends `POST /api/simulations`.
3. `src/app/api/simulations/route.ts` — `POST()` starts the request.
4. `src/lib/http/routeContext.ts` — `createRouteContext()` asks for `locks:simulate`.
5. `src/lib/auth/permissions.ts` — `assertPermission()` throws `AuthorizationError`.
6. `src/lib/http/routeContext.ts` — `errorToResponse()` returns `403`.
7. `src/lib/http/apiClient.ts` — `apiClient()` throws `ApiClientError`.
8. `src/components/dashboard/LockDashboard.tsx` — `combinedError` renders the error text.

## Flow: Invalid transition after release
1. `src/services/__tests__/lockStateTransitions.test.ts` — test acquires a lock through `LockService.acquireLock()`.
2. `src/services/lockService.ts` — `releaseLock()` writes `RELEASED`.
3. `src/repositories/lockRepository.ts` — `save()` persists the released lock row.
4. `src/services/__tests__/lockStateTransitions.test.ts` — test calls `LockService.renewLock()` on the same lock.
5. `src/services/lockService.ts` — `renewLock()` loads the row and calls `canRenew(lock)`.
6. `src/services/lockStateMachine.ts` — `canRenew()` returns `false` for `RELEASED`.
7. `src/services/lockService.ts` — returns `{ ok: false, failure: { code: "INVALID_TRANSITION" } }`.

## Flow: Concurrent simulation request set
1. `src/components/dashboard/SimulationPanel.tsx` — submit handler calls `onSubmit()`.
2. `src/components/dashboard/LockDashboard.tsx` — `simulationMutation.mutate(simulationForm)` fires.
3. `src/hooks/useLockActions.ts` — `simulationMutation` posts to `/api/simulations`.
4. `src/app/api/simulations/route.ts` — `POST()` authenticates and parses `runSimulationSchema`.
5. `src/services/simulationService.ts` — `run()` selects actors and launches overlapping promise work.
6. `src/services/lockService.ts` — each simulated request calls `acquireLock()`.
7. `src/repositories/lockRepository.ts` — `acquireOptimistically()` or `acquirePessimistically()` decides the winner.
8. `src/services/lockService.ts` — successful attempts later call `releaseLock()`.
9. `src/services/simulationService.ts` — returns sorted `attempts` plus `finalLocks`.
10. `src/components/dashboard/SimulationPanel.tsx` — renders the timeline result cards.
