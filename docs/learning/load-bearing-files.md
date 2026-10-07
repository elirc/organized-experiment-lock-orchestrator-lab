# Load-Bearing Files

## src/services/lockService.ts
- What it does: Owns lock acquisition, renewal, release, expiry cleanup, fallback behavior, and audit emission.
- What calls it: `src/app/api/locks/route.ts`, `src/app/api/locks/[lockId]/renew/route.ts`, `src/app/api/locks/[lockId]/release/route.ts`, and `src/services/simulationService.ts`.
- What it calls: `src/repositories/lockRepository.ts`, `src/repositories/lockAuditRepository.ts`, `src/services/lockStateMachine.ts`, and `src/lib/utils/time.ts`.
- What would break or become insecure if this file were wrong: Invalid transitions would slip through, ownership checks would fail open, and the dashboard could display false lock state.
- What a junior engineer would likely miswrite here: They would update the lock row directly in the route and forget to write audit events or apply state guards.

## src/repositories/lockRepository.ts
- What it does: Encapsulates lock persistence behavior, per-scope serialization, optimistic compare-and-swap, and lease expiry writes.
- What calls it: `src/services/lockService.ts`.
- What it calls: `src/lib/db/storeSingleton.ts` and `src/lib/utils/id.ts`.
- What would break or become insecure if this file were wrong: Two actors could both believe they acquired the same lock, or version conflicts would be silently ignored.
- What a junior engineer would likely miswrite here: They would separate the read and write steps and accidentally destroy atomicity.

## src/lib/http/routeContext.ts
- What it does: Resolves session, enforces permission checks, and turns expected auth errors into HTTP responses.
- What calls it: All route files under `src/app/api`.
- What it calls: `src/lib/auth/session.ts` and `src/lib/auth/permissions.ts`.
- What would break or become insecure if this file were wrong: Protected endpoints would allow unauthorized access or would parse and mutate before rejecting.
- What a junior engineer would likely miswrite here: They would let each route decide auth rules itself.

## src/lib/auth/permissions.ts
- What it does: Maps roles to permissions and throws the reusable authorization error.
- What calls it: `src/lib/http/routeContext.ts` and `src/lib/auth/session.ts`.
- What it calls: `src/domain/locks/types.ts`.
- What would break or become insecure if this file were wrong: Role capabilities would drift across endpoints and tests would no longer reflect real policy.
- What a junior engineer would likely miswrite here: They would compare raw role strings inline inside handlers.

## src/lib/validation/lockSchemas.ts
- What it does: Defines the write-side Zod schemas for lock APIs.
- What calls it: `src/app/api/locks/route.ts`, `src/app/api/locks/[lockId]/renew/route.ts`, and `src/app/api/locks/[lockId]/release/route.ts`.
- What it calls: `zod`.
- What would break or become insecure if this file were wrong: Invalid lease durations or malformed payloads would leak into the state machine.
- What a junior engineer would likely miswrite here: They would only validate field presence and skip operational constraints like max text length and lease bounds.

## src/services/simulationService.ts
- What it does: Produces the concurrent-request experiment that validates the lock design.
- What calls it: `src/app/api/simulations/route.ts`.
- What it calls: `src/services/lockService.ts`, `src/repositories/userRepository.ts`, and `src/lib/utils/id.ts`.
- What would break or become insecure if this file were wrong: The simulator would serialize requests accidentally and give false confidence in concurrency correctness.
- What a junior engineer would likely miswrite here: They would run requests in a loop instead of overlapping promises.

## src/components/dashboard/LockDashboard.tsx
- What it does: Composes the dashboard page, actor switching, read model queries, and write mutations.
- What calls it: `src/app/page.tsx`.
- What it calls: `src/hooks/useLockDashboard.ts`, `src/hooks/useLockActions.ts`, and presentation components.
- What would break or become insecure if this file were wrong: Users could think they are testing one actor while requests are still sent under another auth header.
- What a junior engineer would likely miswrite here: They would put acquisition rules or owner checks into click handlers.

## src/lib/db/mockStore.ts
- What it does: Provides the shared in-memory store and the serialized execution primitive used by repositories.
- What calls it: `src/repositories/lockRepository.ts`, `src/repositories/lockAuditRepository.ts`, and `src/repositories/userRepository.ts`.
- What it calls: `src/lib/db/mockData.ts`.
- What would break or become insecure if this file were wrong: The whole learning project would stop behaving like a coordinated system and race-condition demos would become fake.
- What a junior engineer would likely miswrite here: They would create a new store instance per request.

## src/lib/db/storeSingleton.ts (added)
- What it does: Exposes one `MockStore` per Node process via `globalThis.__lockLabStore` (`src/lib/db/storeSingleton.ts:14-22`).
- What calls it: `src/repositories/lockRepository.ts:13`, `src/repositories/lockAuditRepository.ts:13`, `src/repositories/userRepository.ts:13`, and the two service test files that call `store.resetForTests()` (`src/services/__tests__/lockOwnershipIsolation.test.ts:8`, `src/services/__tests__/lockStateTransitions.test.ts:8`).
- What it calls: `src/lib/db/mockStore.ts`.
- What would break or become insecure if this file were wrong: Without the `globalThis` hop, `next dev` hot reload would discard lock state and the per-scope promise chains. With it, the store is still per-process: two processes would each grant the same scope.
- What a junior engineer would likely miswrite here: Assuming this makes the lock "distributed".

## src/lib/http/apiClient.ts (added)
- What it does: Adds the actor header to every browser request and throws on non-2xx (`src/lib/http/apiClient.ts:22-43`).
- What calls it: `src/hooks/useLockDashboard.ts` and `src/hooks/useLockActions.ts`.
- What it calls: `fetch`.
- What would break or become insecure if this file were wrong: Forgetting the header silently turns every request into Olivia (`src/lib/auth/session.ts:16`, `:28`). Today's version also discards lock-failure detail: it reads `payload.message`, which lock failures do not have (`:39`).
- What a junior engineer would likely miswrite here: Assuming every error body has the same shape. Auth errors are `{ message }`; lock failures are `{ ok: false, failure: { code, message, ... } }`.

## Verified risk per file

The "what would break" lines above describe hypothetical regressions. This table records what is already true in the current code for each load-bearing file.

| File | Already-present issue | Evidence | Severity in a learning lab / in production |
| --- | --- | --- | --- |
| `src/services/lockService.ts` | Pre-check conflicts skip audit and contention metrics | `:47-49` vs `:75-94` | low / medium (misleading ops metrics) |
| `src/services/lockService.ts` | Ownership is per-user, not per-lease; `ownerToken` never checked | `:139`, `:197`; token written at `src/repositories/lockRepository.ts:114` | low / high (stale-holder release, scratch check C8) |
| `src/services/lockService.ts` | Admin renew of others is not flagged in audit metadata | `:139`, `:167-175` | low / medium |
| `src/repositories/lockRepository.ts` | Only acquire is serialized; other writes use bare `save()` | `:42-48`, `:84-100` | none in-process / high if ported to an async DB without a transaction |
| `src/repositories/lockRepository.ts` | Row id reused across holders, so lease history lives only in the audit log | `:106` | low / medium |
| `src/lib/http/routeContext.ts` | `ZodError` and JSON `SyntaxError` become 500 | `:31-41` | low / medium (wrong status, no logging) |
| `src/lib/auth/permissions.ts` | `locks:force_release` granted but unused | `:15` | low / medium (permission map is not the real policy) |
| `src/lib/auth/session.ts` | Missing header → default operator; header is unauthenticated | `:16`, `:28` | expected for a demo / critical if copied |
| `src/lib/validation/lockSchemas.ts` | Bounds are sound; comment at `:27` refers to a refinement that does not exist | `:18-35` | cosmetic |
| `src/services/simulationService.ts` | Release result ignored; actors impersonated with the caller's permissions; critical sections never overlap | `:43`, `:68-84`, `:40` | low / medium |
| `src/components/dashboard/LockDashboard.tsx` | Error banner shows "Request failed." for all lock failures (via `apiClient`) | `:78-87` | low |
| `src/lib/db/mockStore.ts` | `runSerialized` is correct (scratch check C2) | `:64-84` | — |

## If you only have ten minutes

Read, in this order: `src/services/lockService.ts:40-122` (acquire), `src/repositories/lockRepository.ts:46-82` (the gate's two callers), `src/lib/db/mockStore.ts:64-84` (the gate), `src/services/lockService.ts:180-238` (release and the ownership rule). Those roughly 200 lines contain every concurrency decision in the app.
