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
