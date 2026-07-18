# Concepts Demonstrated

## Service layer
Where to look: `src/services/lockService.ts` — `acquireLock()`, `renewLock()`, and `releaseLock()` own lifecycle rules instead of the route handlers.
Also see: `src/app/api/locks/route.ts` for the thin transport layer that delegates to the service.
Risk if wrong: Business rules get duplicated across routes and drift into inconsistent behavior.

## Repository pattern
Where to look: `src/repositories/lockRepository.ts` — `acquireOptimistically()` and `acquirePessimistically()` hide persistence mechanics from the service layer.
Also see: `src/repositories/lockAuditRepository.ts` for a second repository with a narrower responsibility.
Risk if wrong: Services become tightly coupled to storage details and transaction semantics become harder to review.

## Zod validation boundary
Where to look: `src/lib/validation/lockSchemas.ts` — `acquireLockSchema.parse()` is called in `src/app/api/locks/route.ts`.
Also see: `src/lib/validation/simulationSchemas.ts` for the simulator boundary.
Risk if wrong: Invalid payloads become state-machine inputs and cause subtle operational bugs.

## Auth/session flow
Where to look: `src/lib/auth/session.ts` — `resolveSession()` turns `x-demo-user-id` into a server-resolved `Session`.
Also see: `src/lib/http/routeContext.ts` for where the session becomes an enforced route boundary.
Risk if wrong: The client can impersonate roles or requests mutate state before identity is known.

## Role-based access control
Where to look: `src/lib/auth/permissions.ts` — `rolePermissions` and `assertPermission()` define and enforce RBAC.
Also see: `src/app/api/simulations/route.ts` where `locks:simulate` is enforced.
Risk if wrong: Roles drift across endpoints, and forbidden actions become available through overlooked routes.

## State transitions
Where to look: `src/services/lockStateMachine.ts` — `canRenew()`, `canRelease()`, and `canReacquire()` define legal lifecycle moves.
Also see: `src/services/lockService.ts` where those guards are applied before persistence.
Risk if wrong: Released or expired locks can be silently revived or mutated into impossible states.

## Optimistic locking
Where to look: `src/repositories/lockRepository.ts` — `acquireOptimistically()` compares `expectedVersion` inside the serialized mutation block.
Also see: `src/services/lockService.ts` where the service decides when to take the optimistic path.
Risk if wrong: Version checks become stale reads and concurrent acquisitions can both succeed.

## Pessimistic locking
Where to look: `src/repositories/lockRepository.ts` — `acquirePessimistically()` uses `mutateScope()` to serialize mutation on one scope.
Also see: `src/lib/db/mockStore.ts` for the `runSerialized()` primitive behind that behavior.
Risk if wrong: Critical sections stop being exclusive and the lock loses its core guarantee.

## Audit logging
Where to look: `src/repositories/lockAuditRepository.ts` — `create()` writes audit events for each transition.
Also see: `src/services/lockService.ts` where audit writes are emitted in the same lifecycle path as lock state changes.
Risk if wrong: Operators lose the ability to reconstruct who changed what and when.

## Operational read model
Where to look: `src/services/dashboardService.ts` — `getDashboard()` builds `summary`, `locks`, and `events` for the UI.
Also see: `src/components/dashboard/LockDashboard.tsx` for how the client consumes that read model without recomputing it.
Risk if wrong: Different clients show different counts or stale operational truth.

## Concurrency simulation
Where to look: `src/services/simulationService.ts` — `run()` launches overlapping lock attempts and returns the sorted timeline.
Also see: `src/app/api/simulations/route.ts` for the protected endpoint that exposes it.
Risk if wrong: The demo teaches false confidence because the "concurrent" requests are actually serialized.

## Multi-tenancy omission
Where to look: `docs/architecture/auth-and-permissions.md` — the "Multi-tenancy" section explains why it is not included and where it would be added.
Also see: `prisma/schema.prisma` and `src/repositories/lockRepository.ts` for the primary files that would need `tenantId`.
Risk if wrong: A later multi-tenant migration becomes invasive because auth and repository seams were not designed up front.
