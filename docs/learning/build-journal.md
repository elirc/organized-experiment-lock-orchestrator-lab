# Build Journal

## Stage 1 — Project framing
- Built: the architecture direction and the initial stack choice.
- Decision: use Next.js + TypeScript + Tailwind + React Query + REST APIs + Prisma schema artifacts.
- Why: the product still benefits from a web dashboard, but the real learning value is in backend service and repository boundaries rather than frontend complexity.

## Stage 2 — Lock domain and persistence model
- Built: `src/domain/locks/types.ts`, `prisma/schema.prisma`, `src/lib/db/mockData.ts`, and `src/lib/db/mockStore.ts`.
- Decision: use a DB-shaped lock row with `scopeKey`, `version`, `ownerUserId`, and `leaseExpiresAt`.
- Why: those fields make optimistic and pessimistic coordination explicit and reviewable.

## Stage 3 — Auth, permissions, and request boundary
- Built: `src/lib/auth/permissions.ts`, `src/lib/auth/session.ts`, `src/lib/http/routeContext.ts`, and `src/lib/validation/*.ts`.
- Decision: enforce permissions before parsing or service calls.
- Why: auth should fail fast and remain centralized.

## Stage 4 — Service and repository behavior
- Built: `src/repositories/*.ts`, `src/services/lockStateMachine.ts`, `src/services/lockService.ts`, `src/services/dashboardService.ts`, and `src/services/simulationService.ts`.
- Decision: keep lifecycle legality in services and state helpers, and keep persistence semantics in repositories.
- Why: that split makes lock behavior reviewable and extensible.

## Stage 5 — API and dashboard
- Built: `src/app/api/**/*.ts`, `src/hooks/*.ts`, and `src/components/dashboard/*.tsx`.
- Decision: use REST instead of tRPC.
- Why: the app has a small, operational API surface, and REST makes request flow easier to trace file by file for learning purposes.

## Stage 6 — Tests and learning docs
- Built: focused tests under `src/app/api/simulations/__tests__`, `src/lib/validation/__tests__`, and `src/services/__tests__`, plus all docs under `docs/architecture` and `docs/learning`.
- Decision: prefer a few high-signal tests over broad shallow coverage.
- Why: the goal is to guard the dangerous edges and explain why they matter.

## Decision Log

### Decision: Lock backend style
- Why it matters: the storage model determines how explicit ownership, expiry, and conflict semantics will be.
- Options:
- Redis lease keys: common in production and fast, but harder to teach cleanly here without a real external runtime.
- DB-backed lock rows: explicit and reviewable, but more verbose and slower than Redis.
- Pure in-memory mutexes: easy to write, but too unrealistic for a distributed-systems learning project.
- Choice: DB-backed lock rows, represented by `prisma/schema.prisma` and implemented through `src/repositories/lockRepository.ts`.
- Why this won: it makes versioning, ownership, lease expiry, and audit history visible in first-class records.
- What junior/mid/senior engineers notice:
- Junior: sees a lock as a row instead of a boolean.
- Mid: notices `scopeKey`, `version`, and `leaseExpiresAt` are the real coordination fields.
- Senior: worries about uniqueness, transaction isolation, and stale read windows, which are surfaced explicitly in `acquireOptimistically()`.

### Decision: Persistence seam for a no-install learning project
- Why it matters: the project needed realistic boundaries without actually installing Postgres or Prisma.
- Options:
- Skip Prisma entirely and use plain TypeScript objects.
- Write real Prisma repositories and leave them un-runnable.
- Keep the Prisma schema as the production contract and back repositories with `src/lib/db/mockStore.ts`.
- Choice: Prisma schema plus mock repositories.
- Why this won: the data model still looks like production, but the project stays runnable as source-only learning material.
- What junior/mid/senior engineers notice:
- Junior: sees that "mocked" does not mean "unstructured."
- Mid: notices the repository seam is what makes later DB migration possible.
- Senior: notices the schema and repository contracts are aligned even though the backing store is fake.

### Decision: Auth model
- Why it matters: auth and RBAC had to exist from day one even in a demo project.
- Options:
- Hide auth in the UI only.
- Put role checks inline inside each route.
- Resolve a session once per request and centralize permission checks in reusable helpers.
- Choice: `resolveSession()` plus `createRouteContext()`.
- Why this won: it keeps request auth reviewable and prevents role checks from scattering through handlers and components.
- What junior/mid/senior engineers notice:
- Junior: learns that a selected user in the UI is not a permission source.
- Mid: notices route-level auth and resource-level ownership are separate checks.
- Senior: looks for where client input stops being trusted, which happens in `src/lib/auth/session.ts`.

### Decision: Transport style
- Why it matters: the request flow needed to stay easy to trace in the docs.
- Options:
- REST routes under `src/app/api`.
- tRPC procedures.
- Server actions only.
- Choice: REST routes.
- Why this won: the explicit request path from component to hook to route to validation to service is easier for a learning project to follow.
- What junior/mid/senior engineers notice:
- Junior: can trace each request with less framework indirection.
- Mid: notices thin routes and fat services.
- Senior: notices the transport is swappable because the services do not depend on React.

## PR Slices

### Slice 1 — Core lock domain and persistence seam
- Purpose in one sentence: Define the data model and the fake-but-transactional backing store.
- Files containing novel logic: `prisma/schema.prisma`, `src/domain/locks/types.ts`, `src/lib/db/mockStore.ts`, `src/repositories/lockRepository.ts`
- Reviewer focus:
- `src/lib/db/mockStore.ts` — verify `runSerialized()` in the middle of the file really serializes same-scope work.
- `src/repositories/lockRepository.ts` — verify `acquireOptimistically()` checks the current version inside the atomic section.
- `prisma/schema.prisma` — verify `scopeKey` is unique and `leaseExpiresAt` is indexed with state.
- Junior reviewer trap: approving the repository without questioning whether the compare-and-swap is actually atomic.

### Slice 2 — Auth, RBAC, and validation boundary
- Purpose in one sentence: Create explicit auth and request validation before any business logic runs.
- Files containing novel logic: `src/lib/auth/permissions.ts`, `src/lib/auth/session.ts`, `src/lib/http/routeContext.ts`, `src/lib/validation/lockSchemas.ts`, `src/lib/validation/simulationSchemas.ts`
- Reviewer focus:
- `src/lib/http/routeContext.ts` — verify auth runs before parsing or service calls near the top of `createRouteContext()`.
- `src/lib/auth/permissions.ts` — verify the role mapping actually matches the product rules.
- `src/lib/validation/simulationSchemas.ts` — verify simulator limits are bounded.
- Junior reviewer trap: approving UI-based restrictions without checking the server-side permission guard.

### Slice 3 — Lock lifecycle and audit behavior
- Purpose in one sentence: Implement acquisition, renewal, release, conflict fallback, expiry cleanup, and audit emission.
- Files containing novel logic: `src/services/lockStateMachine.ts`, `src/services/lockService.ts`, `src/repositories/lockAuditRepository.ts`
- Reviewer focus:
- `src/services/lockService.ts` — verify owner checks in `renewLock()` and `releaseLock()` and conflict handling in `acquireLock()`.
- `src/services/lockStateMachine.ts` — verify transition helpers encode the intended lifecycle.
- `src/repositories/lockAuditRepository.ts` — verify events are created on every meaningful transition.
- Junior reviewer trap: approving happy-path acquisition without checking invalid transitions or ownership rejection.

### Slice 4 — API routes and simulator endpoint
- Purpose in one sentence: Expose the backend behavior through REST routes with consistent status mapping.
- Files containing novel logic: `src/app/api/locks/route.ts`, `src/app/api/locks/[lockId]/renew/route.ts`, `src/app/api/locks/[lockId]/release/route.ts`, `src/app/api/simulations/route.ts`, `src/lib/http/lockApiResponse.ts`
- Reviewer focus:
- `src/app/api/locks/route.ts` — verify validation and auth happen before service calls.
- `src/app/api/simulations/route.ts` — verify `locks:simulate` is required.
- `src/lib/http/lockApiResponse.ts` — verify domain failures map to the right HTTP statuses.
- Junior reviewer trap: approving 200 responses for conflict cases because "the body still explains the failure."

### Slice 5 — Dashboard, tests, and learning materials
- Purpose in one sentence: Add the operator-facing dashboard and pin the risky edges with targeted tests and docs.
- Files containing novel logic: `src/components/dashboard/LockDashboard.tsx`, `src/hooks/useLockActions.ts`, `src/app/api/simulations/__tests__/route.test.ts`, `src/services/__tests__/lockOwnershipIsolation.test.ts`, `docs/learning/flow-traces.md`
- Reviewer focus:
- `src/components/dashboard/LockDashboard.tsx` — verify auth context switching really flows through the actor header.
- `src/hooks/useLockActions.ts` — verify mutations invalidate the dashboard query.
- `src/services/__tests__/lockOwnershipIsolation.test.ts` — verify ownership boundaries are covered.
- Junior reviewer trap: approving the dashboard visuals without checking that the selected actor actually changes backend behavior.
