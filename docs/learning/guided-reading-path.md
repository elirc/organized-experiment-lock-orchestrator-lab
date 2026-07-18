# Guided Reading Path

## Step 1 — src/domain/locks/types.ts
**Why read this:** It names the system's core nouns before you read behavior.
**What to look for:** The split between `AcquireLockInput`, `LockRecord`, `LockActionResponse`, and `Session`.
**What to trace:** This file is imported by `src/services/lockService.ts`, `src/lib/auth/session.ts`, and the dashboard hooks.
**What a junior would likely miss:** Request payload types and persisted record types are deliberately different because they carry different responsibilities.

## Step 2 — prisma/schema.prisma
**Why read this:** It shows the production-shaped persistence model the mock store is imitating.
**What to look for:** `scopeKey`, `version`, `leaseExpiresAt`, and the `User` to `LockRecord` to `LockAuditEvent` relationships.
**What to trace:** Compare this file to `src/lib/db/mockStore.ts` and `src/repositories/lockRepository.ts`.
**What a junior would likely miss:** The lock is not just a mutex flag; it is a lease record with ownership and lifecycle fields.

## Step 3 — src/lib/db/mockStore.ts
**Why read this:** It is the hidden infrastructure seam that makes concurrent mutation behavior possible in the mock project.
**What to look for:** `runSerialized()` and how it creates a per-scope execution queue.
**What to trace:** This file is used by `src/repositories/lockRepository.ts`, `src/repositories/lockAuditRepository.ts`, and `src/repositories/userRepository.ts`.
**What a junior would likely miss:** Even a fake store needs an atomic section if you want to teach race conditions honestly.

## Step 4 — src/lib/auth/permissions.ts
**Why read this:** It is the single source of truth for RBAC.
**What to look for:** `rolePermissions`, `hasPermission()`, and `assertPermission()`.
**What to trace:** `src/lib/http/routeContext.ts` calls this file before requests enter service logic.
**What a junior would likely miss:** UI-level button hiding is not authorization; this file is.

## Step 5 — src/lib/auth/session.ts
**Why read this:** It turns a request into an authenticated actor.
**What to look for:** `resolveSession()` and the fact that it resolves a user record instead of trusting client role input.
**What to trace:** `src/lib/http/routeContext.ts` calls this file, and `src/repositories/userRepository.ts` backs it.
**What a junior would likely miss:** Even demo auth should resolve server-owned identity data.

## Step 6 — src/lib/http/routeContext.ts
**Why read this:** It is where auth actually becomes an API boundary guard.
**What to look for:** `createRouteContext()` and `errorToResponse()`.
**What to trace:** Every API route in `src/app/api` calls this before parsing or service execution.
**What a junior would likely miss:** Rejecting early is part of correctness, not just performance polish.

## Step 7 — src/lib/validation/lockSchemas.ts
**Why read this:** It is the Zod boundary for the most important write paths.
**What to look for:** `acquireLockSchema`, `renewLockSchema`, and `releaseLockSchema`.
**What to trace:** These schemas are parsed in `src/app/api/locks/route.ts` and lock subroutes.
**What a junior would likely miss:** Input shape validation and state transition validation are different jobs; this file only owns the first.

## Step 8 — src/repositories/lockRepository.ts
**Why read this:** It shows how persistence semantics differ between optimistic and pessimistic locking.
**What to look for:** `acquireOptimistically()`, `acquirePessimistically()`, `mutateScope()`, and `expireLocks()`.
**What to trace:** `src/services/lockService.ts` is the main caller, and `src/lib/db/storeSingleton.ts` is the backing store seam.
**What a junior would likely miss:** Optimistic locking still needs an atomic compare-and-swap at write time.

## Step 9 — src/services/lockStateMachine.ts
**Why read this:** It isolates lifecycle legality from persistence and transport.
**What to look for:** `canRenew()`, `canRelease()`, and `canReacquire()`.
**What to trace:** `src/services/lockService.ts` uses these guards before changing state.
**What a junior would likely miss:** Small pure transition helpers make it much easier to test and review invalid states.

## Step 10 — src/services/lockService.ts
**Why read this:** This is the core of the system.
**What to look for:** `acquireLock()`, `renewLock()`, `releaseLock()`, `expireActiveLocks()`, and `conflictResponse()`.
**What to trace:** Route handlers call into this file, and this file calls both repositories plus `src/services/lockStateMachine.ts`.
**What a junior would likely miss:** Conflict handling, ownership checks, audit writes, and expiry cleanup all belong to the same lifecycle owner.

## Step 11 — src/services/simulationService.ts
**Why read this:** It turns the lock service into a concurrency teaching tool.
**What to look for:** `run()` and the staggered `sleep()` pattern.
**What to trace:** `src/app/api/simulations/route.ts` calls this, and it in turn calls `LockService.acquireLock()` and `LockService.releaseLock()`.
**What a junior would likely miss:** A "simulation" that does not deliberately overlap requests can teach the wrong system behavior.

## Step 12 — src/components/dashboard/LockDashboard.tsx
**Why read this:** It shows the frontend staying thin over a backend-heavy design.
**What to look for:** Actor switching, `useDeferredValue`, and how the component delegates all reads and writes to hooks.
**What to trace:** This file calls `src/hooks/useLockDashboard.ts` and `src/hooks/useLockActions.ts`, which in turn hit the API routes.
**What a junior would likely miss:** The form state lives here, but the real rules do not.
