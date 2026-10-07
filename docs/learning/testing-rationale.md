# Testing Rationale

`src/app/api/simulations/__tests__/route.test.ts` — `rejects a viewer who tries to run the simulator`

This is the right auth test for this project because the simulator is the most obviously dangerous non-read endpoint. If this route ever stopped enforcing `locks:simulate` in `src/app/api/simulations/route.ts` and `src/lib/http/routeContext.ts`, a viewer could trigger overlapping workload on demand. A fuller production suite would also test operator success, admin success, and permission drift across every write route.

`src/lib/validation/__tests__/lockSchemas.test.ts` — `rejects lease durations that are too short`

This is worth testing because tiny lease windows are an operational footgun, not just a bad input shape. The Zod boundary in `src/lib/validation/lockSchemas.ts` is preventing a class of production bug where clients submit technically well-formed but unusable lock payloads. A fuller production suite would test max bounds, invalid enums, whitespace-only text, and query-string parsing.

`src/services/__tests__/lockStateTransitions.test.ts` — `rejects renewing a lock after it has already been released`

This is the important state-machine test because delayed or retried clients often replay stale actions. `src/services/lockService.ts` and `src/services/lockStateMachine.ts` must reject that replay or the lifecycle becomes incoherent. A fuller production suite would cover expired-to-renew, double release, reacquire after expiry, and admin override transitions.

`src/services/__tests__/lockOwnershipIsolation.test.ts` — `blocks one operator from releasing another operator's active lock`

This is the right data-isolation test for a non-tenant version of the product. Even without tenant IDs, the lock owner boundary is still a security boundary, and `src/services/lockService.ts` is responsible for enforcing it. A fuller production suite would add admin override success, ownership checks on renew, and cross-resource isolation when many scopes exist at once.

## What each test actually proves (and what it does not)

### `route.test.ts` (`src/app/api/simulations/__tests__/route.test.ts:5-28`)

- Proves: a request with `x-demo-user-id: user_viewer_vera` gets 403 from `POST /api/simulations` before the body is parsed or the service runs. This goes through the real `createRouteContext()` → `resolveSession()` → `UserRepository` → singleton store path, so it is the only test that exercises the real auth chain end to end.
- Does not prove: anything about a missing header. Without the header the caller becomes `user_ops_olivia` (`src/lib/auth/session.ts:16`, `:28`) and would get 201. It also does not assert the response body, so a change that returned 403 for the wrong reason would still pass.
- Hidden dependency: the test relies on the singleton store having been initialised with demo users. It does not call `resetForTests()`; it works because the `MockStore` constructor calls it (`src/lib/db/mockStore.ts:22-24`).

### `lockSchemas.test.ts` (`src/lib/validation/__tests__/lockSchemas.test.ts:5-19`)

- Proves: `acquireLockSchema.safeParse` rejects `leaseDurationSeconds: 1`.
- Does not prove: what the HTTP layer does with that rejection. In the route, `parse()` throws and `errorToResponse()` turns it into a 500 (`src/lib/http/routeContext.ts:31-41`). A route-level test would have caught that the comment at `src/app/api/locks/route.ts:36` ("fail as 400s") is wrong.

### `lockStateTransitions.test.ts` (`src/services/__tests__/lockStateTransitions.test.ts:11-48`)

- Proves: acquire → release → renew returns `INVALID_TRANSITION` for the released row. This runs the real `LockService` against the real singleton store.
- Does not prove: the `LOCK_EXPIRED` branch (`src/services/lockService.ts:154`), double release, or re-acquire after release. It also does not check that a released row can be re-acquired with the same `id` — the behaviour that creates the fencing gap.

### `lockOwnershipIsolation.test.ts` (`src/services/__tests__/lockOwnershipIsolation.test.ts:11-33`)

- Proves: Olivia cannot release the seeded lock owned by Nina.
- Hidden time dependency: the seeded lock is `ACTIVE` only for 45 seconds after `src/lib/db/mockData.ts` is first evaluated (`:16`, `:71`), and `resetForTests()` re-copies the same timestamps. `releaseLock()` runs the ownership check (`src/services/lockService.ts:197`) *before* the state check (`:208`), so the test still returns `LOCK_NOT_OWNER` even if the seed has expired. The test passes for the right reason today, but it would silently start testing a different scenario if someone reordered those two checks.
- Does not prove: anything about renew ownership, admin override, or a same-user stale release.

## Coverage map: lock behaviours vs. tests

| Behaviour | Source | Covered by a repo test? | Covered by a scratch check? |
| --- | --- | --- | --- |
| Viewer cannot simulate | `src/app/api/simulations/route.ts:18` | yes | no |
| Missing header → operator | `src/lib/auth/session.ts:28` | no | no |
| Lease bounds | `src/lib/validation/lockSchemas.ts:23` | yes (min only) | no |
| Zod error → 500 | `src/lib/http/routeContext.ts:31-41` | no | no (needs Zod) |
| State machine guards | `src/services/lockStateMachine.ts:14-25` | partly (RELEASED → renew) | yes (C1, all states) |
| Scope gate ordering | `src/lib/db/mockStore.ts:64-84` | no | yes (C2) |
| Same-turn race caught in-section | `src/repositories/lockRepository.ts:54-67` | no | yes (C3, C4) |
| Pre-check conflict leaves no audit | `src/services/lockService.ts:47-49` | no | yes (C5) |
| Simulator outcome / non-overlap | `src/services/simulationService.ts:30-95` | no | yes (C6, C7, C11) |
| Same-user stale release succeeds | `src/services/lockService.ts:197` | no | yes (C8) |
| Admin override (renew and release) | `src/services/lockService.ts:139`, `:195` | no | yes (C9) |
| Lazy expiry | `src/services/lockService.ts:240-254` | no | yes (C10) |
| Operator cannot release other's lock | `src/services/lockService.ts:197` | yes | yes (C9) |

The scratch checks are described in `docs/learning/guided-reading-path.md` ("How the [RUN] checks were executed"). They ran against a type-stripped transcription of the service, repository, and store code with `node --test`; 11 of 11 pass. The repo's own vitest suite was not run during this documentation pass because dependencies are not installed.

## Tests worth adding next (in priority order)

1. **Stale holder cannot release a newer lease.** Reproduce scratch check C8 in vitest against the real `LockService`. Today it would have to assert `ok: true`; write it as a known-failing case and flip it when `ownerToken` is required on release.
2. **Route returns 400 for invalid payloads.** Call `POST` from `src/app/api/locks/route.ts` with `leaseDurationSeconds: 1`; today the status is 500.
3. **Missing header is rejected.** Today it is accepted as Olivia; decide the intended behaviour and pin it.
4. **Conflict accounting.** Acquire as Olivia, attempt as Pavel, assert one `LOCK_CONFLICT` event; today zero.
5. **Admin renew is audited as an override.** Today `LOCK_RENEWED` metadata contains only `leaseExpiresAt` (`src/services/lockService.ts:172-174`).

Written with the *intended* expectation (reject, 400, 401, one conflict, override flagged), each of these would fail against the current code, which is what makes them useful: they encode a decision the code has not made yet.
