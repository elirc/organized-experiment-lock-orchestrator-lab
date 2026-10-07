# Concepts Demonstrated

## Service layer
Where to look: `src/services/lockService.ts` — `acquireLock()`, `renewLock()`, and `releaseLock()` own lifecycle rules instead of the route handlers.
Also see: `src/app/api/locks/route.ts` for the thin transport layer that delegates to the service.
Risk if wrong: Business rules get duplicated across routes and drift into inconsistent behavior.
In this code: each route body is four statements — context, parse, service call, status mapping (`src/app/api/locks/route.ts:35-44`, `src/app/api/locks/[lockId]/renew/route.ts:22-32`). Every lifecycle method in `LockService` starts the same way: capture `now`, run `expireActiveLocks(now)`, load (`src/services/lockService.ts:41-45`, `:125-127`, `:181-183`). That shared prologue is the service layer doing its job: no route can forget expiry.
Gap: services are constructed per request with default-argument repositories (`src/services/lockService.ts:27-30`, `src/app/api/locks/route.ts:38`), so a test cannot inject a store without going through the `globalThis` singleton. The existing tests work around this with `store.resetForTests()` (`src/services/__tests__/lockStateTransitions.test.ts:8`).

## Repository pattern
Where to look: `src/repositories/lockRepository.ts` — `acquireOptimistically()` and `acquirePessimistically()` hide persistence mechanics from the service layer.
Also see: `src/repositories/lockAuditRepository.ts` for a second repository with a narrower responsibility.
Risk if wrong: Services become tightly coupled to storage details and transaction semantics become harder to review.
In this code: the repository returns a tagged result, `{ ok, lock?, reason? }` (`src/repositories/lockRepository.ts:53`, `:72`), instead of throwing. The service translates `reason` into domain failure codes (`src/services/lockService.ts:96-106`). That keeps HTTP-ish concepts out of the repository.
Gap: the repository also exposes a raw `save()` (`src/repositories/lockRepository.ts:42-44`), and the service uses it for renew, release, and the contention bump (`src/services/lockService.ts:82`, `:160`, `:218`). Those writes bypass `mutateScope()`. The seam is therefore "repository owns acquire semantics", not "repository owns all transaction semantics".

## Zod validation boundary
Where to look: `src/lib/validation/lockSchemas.ts` — `acquireLockSchema.parse()` is called in `src/app/api/locks/route.ts`.
Also see: `src/lib/validation/simulationSchemas.ts` for the simulator boundary.
Risk if wrong: Invalid payloads become state-machine inputs and cause subtle operational bugs.
In this code: lease length is bounded 5-300 s for acquire and renew (`src/lib/validation/lockSchemas.ts:23`, `:34`) but 5-180 s for simulations (`src/lib/validation/simulationSchemas.ts:22`); `scopeId` is trimmed and 2-80 chars (`src/lib/validation/lockSchemas.ts:20`). The `includeReleased` query uses `.transform((value) => value === "true")` (`:37-42`), so `"false"`, `"0"`, and absence all mean `false` — no truthy-string trap.
Gap: the boundary rejects correctly but reports badly. A `ZodError` is not handled by `errorToResponse()` (`src/lib/http/routeContext.ts:31-41`), so invalid input returns HTTP 500, contradicting the comment at `src/app/api/locks/route.ts:36`. Also note the comment at `src/lib/validation/lockSchemas.ts:27` mentions a "refinement" that does not exist; `releaseLockSchema` is a plain object.

## Auth/session flow
Where to look: `src/lib/auth/session.ts` — `resolveSession()` turns `x-demo-user-id` into a server-resolved `Session`.
Also see: `src/lib/http/routeContext.ts` for where the session becomes an enforced route boundary.
Risk if wrong: The client can impersonate roles or requests mutate state before identity is known.
In this code: the client cannot send a role, but it can send any user id, and a missing id defaults to an operator (`src/lib/auth/session.ts:16`, `:28`). So "impersonate roles" is prevented only in the narrow sense; impersonating *users* who hold a role is the designed demo behaviour. Treat this file as the place where real authentication would plug in, not as an example of it.

## Role-based access control
Where to look: `src/lib/auth/permissions.ts` — `rolePermissions` and `assertPermission()` define and enforce RBAC.
Also see: `src/app/api/simulations/route.ts` where `locks:simulate` is enforced.
Risk if wrong: Roles drift across endpoints, and forbidden actions become available through overlooked routes.
In this code: the drift the risk line describes has already started. `locks:force_release` is defined (`src/lib/auth/permissions.ts:15`) but the override it names is implemented as `role === "ADMIN"` inside the service (`src/services/lockService.ts:139`, `:195`), and the UI re-derives write rights from role strings as well (`src/components/dashboard/LockDashboard.tsx:65`, `src/components/dashboard/LocksTable.tsx:49-50`). Three places now encode "admin can override"; only one of them is the permission map.

## State transitions
Where to look: `src/services/lockStateMachine.ts` — `canRenew()`, `canRelease()`, and `canReacquire()` define legal lifecycle moves.
Also see: `src/services/lockService.ts` where those guards are applied before persistence.
Risk if wrong: Released or expired locks can be silently revived or mutated into impossible states.
In this code: renew and release cannot revive a dead lease (scratch check C1; existing test `src/services/__tests__/lockStateTransitions.test.ts:11-48`). Re-acquire *does* revive the row — same `id`, new owner, new token (`src/repositories/lockRepository.ts:102-128`) — which is intended, but means "the lock" and "a lease" are the same object. The `STALE` state in the type is unreachable.

## Optimistic locking
Where to look: `src/repositories/lockRepository.ts` — `acquireOptimistically()` compares `expectedVersion` inside the serialized mutation block.
Also see: `src/services/lockService.ts` where the service decides when to take the optimistic path.
Risk if wrong: Version checks become stale reads and concurrent acquisitions can both succeed.
In this code: the expected version is the one the *server* read a moment earlier (`src/services/lockService.ts:45`, `:54`), not one the client supplied. That is a narrower form of optimistic locking than the textbook one, where the client carries the version it last saw. There is no `expectedVersion` field in `acquireLockSchema` (`src/lib/validation/lockSchemas.ts:18-25`), so a client cannot say "acquire only if nothing changed since I looked". Scratch check C3 shows the compare still works for same-tick races.

## Pessimistic locking
Where to look: `src/repositories/lockRepository.ts` — `acquirePessimistically()` uses `mutateScope()` to serialize mutation on one scope.
Also see: `src/lib/db/mockStore.ts` for the `runSerialized()` primitive behind that behavior.
Risk if wrong: Critical sections stop being exclusive and the lock loses its core guarantee.
In this code: `runSerialized()` (`src/lib/db/mockStore.ts:64-84`) is a promise-chain mutex keyed by scope: each caller stores a `tail` that resolves only after its own `gate` opens (`:67-72`), waits for the previous tail (`:73`), runs, then opens its gate in `finally` (`:79`). It cleans the map entry only if no newer caller has replaced the tail (`:80-82`). Scratch check C2 verifies ordering. Two limits: it serializes only within one process, and the only callers are the two acquire methods. Pessimistic mode is otherwise identical to optimistic minus the version compare.

## Audit logging
Where to look: `src/repositories/lockAuditRepository.ts` — `create()` writes audit events for most transitions (correction: not for pre-check conflicts at `src/services/lockService.ts:47-49`, and never for simulations — see below).
Also see: `src/services/lockService.ts` where audit writes are emitted in the same lifecycle path as lock state changes.
Risk if wrong: Operators lose the ability to reconstruct who changed what and when.
In this code: the audit log is the only lease history, because the lock row is overwritten on each acquisition. Its gaps are therefore real history gaps: conflicts rejected at the pre-check leave no trace; simulated acquisitions are attributed to the impersonated actor (`src/services/simulationService.ts:43`); `LOCK_EXPIRED` is attributed to the lock owner (`src/services/lockService.ts:246`) even when a viewer's page load caused it; admin *renew* of another user's lock is not flagged (only release records `adminOverride`, `src/services/lockService.ts:233`).

## Operational read model
Where to look: `src/services/dashboardService.ts` — `getDashboard()` builds `summary`, `locks`, and `events` for the UI.
Also see: `src/components/dashboard/LockDashboard.tsx` for how the client consumes that read model without recomputing it.
Risk if wrong: Different clients show different counts or stale operational truth.
In this code: `summary` is computed from the same filtered `locks` array the client renders (`src/services/dashboardService.ts:27-37`). `staleLocks` counts `EXPIRED` rows (there are never `STALE` ones). `expiringSoon` is "ACTIVE and expires within 15 s" (`:33-35`, `src/lib/utils/time.ts:21-24`). `recentConflicts` counts `LOCK_CONFLICT` among the newest 24 events (`:28`, `:36`), so it under-reports for the reason given under "Audit logging" and also drops older conflicts as soon as 24 newer events of any type exist. `isExpired()` in `src/lib/utils/time.ts:17-19` is never called; `expireLocks()` inlines the same comparison (`src/repositories/lockRepository.ts:88`).

## Concurrency simulation
Where to look: `src/services/simulationService.ts` — `run()` launches staggered lock attempts with `Promise.all` (start offsets `index * 30` ms, `:40`) and returns the sorted timeline. Correction: the *holds* overlap, but the acquire critical sections do not — see below.
Also see: `src/app/api/simulations/route.ts` for the protected endpoint that exposes it.
Risk if wrong: The demo teaches false confidence because the "concurrent" requests are actually serialized.
In this code: the risk is partly realised. Each attempt resumes from its own timer callback, and the acquire path has no real I/O, so every acquire finishes before the next one starts. Scratch check C6 (default 4 requests, 250 ms hold) produced 1 `RELEASED`, 3 `FALLBACK`, zero `LOCK_CONFLICT` events, and the per-scope chain was never contended; C7 repeated the run with the stagger set to 0 ms and got the same result. What the simulator *does* demonstrate is lease exclusion over time (losers arrive while the winner is holding). What it does not demonstrate is the atomic check-and-set under a true race, which only happens when two acquires start in one synchronous turn (C3).

## Concepts present in the code but not listed above

### Lease (time-bounded ownership)
Where to look: `leaseExpiresAt` set at `src/services/lockService.ts:51` and `:162`; enforced at `src/repositories/lockRepository.ts:88`.
In this code: the lease is enforced lazily and only against the server clock. A holder is never told its lease ended; it finds out on its next renew (`LOCK_EXPIRED`, `src/services/lockService.ts:154`).
Risk if wrong: a holder that pauses past its lease keeps working while someone else holds the scope.

### Fencing token (present, unused)
Where to look: `ownerToken` generated at `src/repositories/lockRepository.ts:114`.
In this code: nothing reads it. Scratch check C8 shows a same-user stale release succeeding against a newer lease.
Risk if wrong: exactly that — split-brain writes after a pause.

### Process-scoped singleton
Where to look: `src/lib/db/storeSingleton.ts:14-22`.
In this code: guarantees one store per Node process and survives hot reload. It is the reason contention is visible at all (the header at `:8-9` says so), and also the reason the lock is not distributed.
Risk if wrong: per-request stores would show no contention; multi-process deployment shows *false* exclusivity.

### Lazy expiry on read paths
Where to look: `src/services/lockService.ts:32-38`.
In this code: `GET /api/locks` writes. That is a valid design (no background worker needed) but it makes read endpoints non-idempotent with respect to the audit log.
Risk if wrong: caching or rate-limiting the read endpoint would silently stop leases from expiring.

## Multi-tenancy omission
Where to look: `docs/architecture/auth-and-permissions.md` — the "Multi-tenancy" section explains why it is not included and where it would be added.
Also see: `prisma/schema.prisma` and `src/repositories/lockRepository.ts` for the primary files that would need `tenantId`.
Risk if wrong: A later multi-tenant migration becomes invasive because auth and repository seams were not designed up front.
