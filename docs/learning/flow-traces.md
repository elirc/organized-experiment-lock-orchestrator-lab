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

Correction to step 7 of this flow: with the simulator's staggered timers, the winner is decided by the *pre-check* in `LockService.acquireLock()` (`src/services/lockService.ts:47-49`), not by the repository. Losers never enter `acquireOptimistically()` / `acquirePessimistically()`. See "Measured timeline of the default simulation" below.

---

## Line numbers for the flows above

| Flow step | File:line |
| --- | --- |
| Dashboard: hooks fire | `src/components/dashboard/LockDashboard.tsx:52-57` |
| Dashboard: GET URL | `src/hooks/useLockDashboard.ts:34` |
| Dashboard: route | `src/app/api/locks/route.ts:18-31` |
| Dashboard: expiry first | `src/services/lockService.ts:34` → `src/repositories/lockRepository.ts:84-100` |
| Acquire: click | `src/components/dashboard/LockDashboard.tsx:255` |
| Acquire: mutation | `src/hooks/useLockActions.ts:34-41` |
| Acquire: optimistic CAS | `src/repositories/lockRepository.ts:54-67` |
| Acquire: audit | `src/services/lockService.ts:85-94` (conflict) / `:109-119` (success) |
| Acquire: invalidate | `src/hooks/useLockActions.ts:28-32` |
| Simulator rejection | `src/app/api/simulations/route.ts:18` → `src/lib/auth/permissions.ts:37-42` → `src/lib/http/routeContext.ts:32-34` |
| Client error | `src/lib/http/apiClient.ts:38-40` → `src/components/dashboard/LockDashboard.tsx:78-87` |
| Invalid transition test | `src/services/__tests__/lockStateTransitions.test.ts:27-47` → `src/services/lockService.ts:150-158` |
| Simulation fan-out | `src/services/simulationService.ts:33-86` |

On the simulator rejection flow: step 1 says "a viewer clicks the simulation button". In the UI a viewer cannot click it — `canRunSimulation` is false for `VIEWER` (`src/components/dashboard/LockDashboard.tsx:65-66`) — so in practice this flow is reached by a direct API call, which is exactly what `src/app/api/simulations/__tests__/route.test.ts` does.

## Flow: Measured timeline of the default simulation

Inputs are the dashboard defaults (`src/components/dashboard/LockDashboard.tsx:31-39`): `OPTIMISTIC`, `requestCount: 4`, `holdDurationMs: 250`, `leaseDurationSeconds: 10`, scope `RESOURCE:invoice-0042`. The timeline below was produced by scratch check C6, which runs a type-stripped transcription of `MockStore`, `LockRepository`, `LockService`, and `SimulationService.run()` under `node --test`.

| t (ms, approx.) | Attempt | Actor | What runs | Result |
| --- | --- | --- | --- | --- |
| 0 | #0 | Alex (ADMIN) | `sleep(0)` → `acquireLock` → pre-check passes (no row) → `runSerialized` → upsert | `ACTIVE`, version 1 |
| 30 | #1 | Olivia | `acquireLock` → pre-check sees `ACTIVE` | `LOCK_HELD` → `FALLBACK` |
| 60 | #2 | Pavel | same | `FALLBACK` |
| 90 | #3 | Nina | same | `FALLBACK` |
| 250 | #0 | Alex | `releaseLock` (owner) | `RELEASED`, version 2 |

Observed: attempt statuses `RELEASED, FALLBACK, FALLBACK, FALLBACK`; actors in that order were `user_admin_alex, user_ops_olivia, user_ops_pavel, user_ops_nina`; zero `LOCK_CONFLICT` audit events; `contentionCount` 0; the per-scope promise chain was never entered while another holder was inside it.

What this means for a learner: the simulator demonstrates *lease exclusion* (arrivals during the hold are turned away) and *fallback reporting*. It does not demonstrate the race that `runSerialized` exists to stop. If you want to see that race, call `acquireLock()` twice in the same synchronous turn — scratch check C3 does exactly this and shows the second call rejected with `LOCK_VERSION_CONFLICT` from inside the serialized section, with one `LOCK_CONFLICT` event and `contentionCount: 1`.

A hypothesis that turned out wrong: before running the checks, the expectation was that removing the 30 ms stagger would make the in-section conflict path fire. Check C7 sets the stagger to 0 ms and still observes zero in-section conflicts, because `setTimeout(resolve, 0)` still gives each attempt its own timer callback and the acquire path completes inside the microtask queue before the next callback runs.

## Flow: Stale holder releases a newer lease (no fencing)

Reproduced by scratch check C8.

1. `src/services/lockService.ts:40-121` — Olivia's worker A acquires `RESOURCE:invoice-0042` (PESSIMISTIC). Row `id` is new; `ownerToken` is `lease_…` (call it T1).
2. Time passes beyond `leaseExpiresAt` while worker A is paused.
3. `src/services/lockService.ts:42` — Olivia's worker B calls acquire; `expireActiveLocks()` marks the row `EXPIRED` (`src/repositories/lockRepository.ts:88-95`).
4. `src/services/lockService.ts:47` — pre-check passes (row is not `ACTIVE`).
5. `src/repositories/lockRepository.ts:106` — upsert reuses the same row `id`; `:114` writes a new token T2.
6. Worker A wakes and posts `POST /api/locks/<same id>/release` with any reason.
7. `src/services/lockService.ts:197` — `lock.ownerUserId === session.user.id` (both are Olivia), so the ownership check passes.
8. `src/services/lockService.ts:208` — `canRelease` passes (worker B's lease is `ACTIVE`).
9. `src/services/lockService.ts:218-224` — the row becomes `RELEASED`. Worker B still believes it holds the lock.

Nothing in steps 6-9 looks at T1 or T2. The same sequence works with an ADMIN as worker A for *any* owner, because of the override at `:195`.

## Flow: A read that expires a lease

1. A viewer (Vera) loads the dashboard or toggles "Show released locks", which issues `GET /api/locks`. (There is no polling: `src/app/providers.tsx:12-13` sets `staleTime: 5_000` and `refetchOnWindowFocus: false`, and `useLockDashboard` sets no `refetchInterval`, so the dashboard only refetches on mount, key change, or mutation invalidation.)
2. `src/app/api/locks/route.ts:20` — `locks:read` passes for VIEWER.
3. `src/services/dashboardService.ts:27` → `src/services/lockService.ts:34` → `src/repositories/lockRepository.ts:84-100` — the seeded `JOB:inventory-sync-nightly` lock (expires 45 s after process start, `src/lib/db/mockData.ts:71`) is saved as `EXPIRED`, `version` 7 → 8.
4. `src/services/lockService.ts:243-253` — a `LOCK_EXPIRED` event is written with `actorUserId: "user_ops_nina"` (the owner), not Vera.
5. The response includes the now-`EXPIRED` row; the "Stale or expired" card shows 1.

The viewer has no write permission (`src/lib/auth/permissions.ts:17`) yet caused a write. That is acceptable for lazy expiry but worth knowing when you read the audit log. A related consequence of "no polling": a lease that expires while everybody is just looking at the dashboard keeps showing as `ACTIVE` in every open browser until something triggers a refetch.

## Flow: Validation failure becomes a 500

1. A client posts `{ "leaseDurationSeconds": 1, ... }` to `POST /api/locks`.
2. `src/app/api/locks/route.ts:35` — auth passes.
3. `src/app/api/locks/route.ts:37` — `acquireLockSchema.parse()` throws `ZodError` (minimum is 5, `src/lib/validation/lockSchemas.ts:23`).
4. `src/app/api/locks/route.ts:45-46` — caught, passed to `errorToResponse()`.
5. `src/lib/http/routeContext.ts:32` — not an auth error. `:36` — `ZodError` has no numeric `status`. `:40` — returns 500 `"Unexpected server error."`.

The existing validation test (`src/lib/validation/__tests__/lockSchemas.test.ts:5-19`) proves step 3 with `safeParse` but never goes through the route, so step 5 is untested.
