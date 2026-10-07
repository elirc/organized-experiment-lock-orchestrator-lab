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

## Step 13 — src/lib/db/storeSingleton.ts and src/lib/http/apiClient.ts (added after verification)
**Why read this:** These two short files decide what "distributed" and "error handling" actually mean in this app.
**What to look for:** `globalThis.__lockLabStore` (`src/lib/db/storeSingleton.ts:18-22`) and `payload.message ?? "Request failed."` (`src/lib/http/apiClient.ts:39`).
**What to trace:** Every repository imports `store` from the singleton; every hook goes through `apiClient`.
**What a junior would likely miss:** The lock is process-wide, not distributed; and lock failures (`{ ok: false, failure }`) have no top-level `message`, so the UI shows "Request failed." for all of them.

## Corrections to the steps above

- Step 3 says `mockStore.ts` is "used by" the three repositories. Strictly, they import the instance from `src/lib/db/storeSingleton.ts:18`; `mockStore.ts` only defines the class. The difference matters: a test that constructs `new MockStore()` gets a separate world that no service can see.
- Step 6 says every API route calls `createRouteContext()` "before parsing or service execution". True. But the parse errors that follow are converted by `errorToResponse()`, which has no `ZodError` branch (`src/lib/http/routeContext.ts:31-41`), so they become 500s.
- Step 8 says "Optimistic locking still needs an atomic compare-and-swap at write time." True, and present (`src/repositories/lockRepository.ts:58`). But in this codebase the expected version is read by the server one line earlier (`src/services/lockService.ts:45`, `:54`), not supplied by the client, so the compare can only fail during a same-turn race.
- Step 11 says "a simulation that does not deliberately overlap requests can teach the wrong system behavior". The simulation overlaps holds, not acquire critical sections (scratch checks C6 and C7 below).

## Goal / Check exercise ladder

Work through these in order. Each rung names the file:line it depends on. Rungs marked **[RUN]** were executed during the verification pass (method and results below); the others are for you to do in the real project with `npm test` once dependencies are installed.

### Rung 1 — read the state machine

**Goal:** Predict `canRenew`, `canRelease`, `canReacquire` for each of `ACTIVE`, `EXPIRED`, `RELEASED`, `STALE`, and `null`.
**Check [RUN, C1]:** Only `ACTIVE` renews/releases; everything except `ACTIVE` (and `null`) can be reacquired (`src/services/lockStateMachine.ts:14-25`). Passed.

### Rung 2 — understand the scope gate

**Goal:** Explain why `tail = previous.then(() => gate)` (`src/lib/db/mockStore.ts:70`) is stored *before* `await previous` (`:73`).
**Check [RUN, C2]:** Start three overlapping operations on one key, the first one slow. Observed log: `start a, end a, start b, end b, start c, end c`, and the `scopeChains` map is empty afterwards (`:80-82`). Passed. If the tail were stored after the `await`, the second and third callers would both chain off the same `previous` and run concurrently.

### Rung 3 — find the check-then-set

**Goal:** Locate the read that happens outside the gate and the read that happens inside it.
**Check:** Outside: `src/services/lockService.ts:45`. Inside: `src/repositories/lockRepository.ts:55` (optimistic) and `:74` (pessimistic). The inside read is the authoritative one.

### Rung 4 — prove the gate catches a race

**Goal:** Make two acquires pass the outside check simultaneously.
**Check [RUN, C3/C4]:** `Promise.all([acquire(Olivia), acquire(Pavel)])` in one synchronous turn. Optimistic: second result is `LOCK_VERSION_CONFLICT`. Pessimistic: second is `LOCK_HELD`. In both cases exactly one `LOCK_CONFLICT` event is written and (optimistic) `contentionCount` becomes 1. Passed.

### Rung 5 — find what the gate does not cover

**Goal:** List every write to the lock map that does not go through `runSerialized`.
**Check:** `save()` calls at `src/services/lockService.ts:82`, `:160`, `:218`, and `src/repositories/lockRepository.ts:89` (inside `expireLocks`). Explain why they are still safe in one process (no `await` between read and write) and why they would not be against a real database.

### Rung 6 — measure the conflict metrics

**Goal:** Predict "Recent conflicts" after acquiring a lock as Olivia and then trying the same scope as Pavel.
**Check [RUN, C5]:** Pavel gets `LOCK_HELD` from the pre-check; zero `LOCK_CONFLICT` events; `contentionCount` stays 0. Passed — this confirms the metric under-counts.

### Rung 7 — measure the simulator

**Goal:** Predict the outcome of the default simulation and whether the gate is ever contended.
**Check [RUN, C6]:** `RELEASED, FALLBACK, FALLBACK, FALLBACK`; actors Alex, Olivia, Pavel, Nina; zero `LOCK_CONFLICT`; gate never contended. Passed.
**Check [RUN, C7]:** Same with the 30 ms stagger set to 0. Expected (hypothesis) that conflicts would appear; observed zero. The first version of this check asserted 3 conflicts and **failed**; it was rewritten to assert what the code actually does. Each `setTimeout` callback runs the whole acquire path to completion in microtasks before the next callback.

### Rung 8 — break ownership with a stale holder

**Goal:** Release a newer lease using an older lease's identity.
**Check [RUN, C8]:** Olivia acquires, the row is forced past expiry, Olivia acquires again (same row `id`, different `ownerToken`), then the "old" Olivia releases by id → `ok: true`, row `RELEASED`. Passed — fencing gap confirmed.

### Rung 9 — admin override

**Goal:** Confirm who can renew and release another user's lock.
**Check [RUN, C9]:** Olivia releasing Nina's lock → `LOCK_NOT_OWNER`; Alex (ADMIN) renewing it → `ok`; Alex releasing it → `ok`. Passed.

### Rung 10 — lazy expiry

**Goal:** Show that time alone does not expire a lease.
**Check [RUN, C10]:** Force `leaseExpiresAt` into the past; the stored row is still `ACTIVE`; the owner's renew then returns `LOCK_EXPIRED` and the row becomes `EXPIRED`. Passed.

### Rung 11 — actor selection

**Goal:** Predict the actors for `requestCount: 6`.
**Check [RUN, C11]:** `alex, olivia, pavel, nina, alex, olivia` — the admin is always actor #0 and identities repeat. Passed.

### Rung 12 — HTTP status for bad input (do it in the real project)

**Goal:** Determine the status of `POST /api/locks` with `leaseDurationSeconds: 1`.
**Check:** Write a route-level test modelled on `src/app/api/simulations/__tests__/route.test.ts` that calls `POST` from `src/app/api/locks/route.ts` with an `OPERATOR` header. Based on `src/lib/http/routeContext.ts:31-41` the honest expectation is `500`. Then add a `ZodError` branch to `errorToResponse()` and flip the expectation to `400`.

### Rung 13 — fencing fix (do it in the real project)

**Goal:** Make rung 8 fail.
**Check:** Require `ownerToken` on release (and renew), compare it with `lock.ownerToken`, and add a vitest case reproducing rung 8 that now expects `LOCK_NOT_OWNER`.

### Rung 14 — honest conflict accounting (do it in the real project)

**Goal:** Make rung 6 report one conflict.
**Check:** Record `LOCK_CONFLICT` and bump `contentionCount` on the pre-check path (`src/services/lockService.ts:47-49`), then rerun the default simulation in the browser and confirm the "Recent conflicts" card reads 3.

## How the [RUN] checks were executed

- No packages were installed and the real vitest suite was **not** run (there is no `node_modules`).
- The lock logic was transcribed, with TypeScript types removed and no behavioural changes, from `src/lib/db/mockStore.ts`, `src/repositories/lockRepository.ts`, `src/services/lockService.ts`, `src/services/lockStateMachine.ts`, `src/services/simulationService.ts`, and the user list in `src/lib/db/mockData.ts` into a single scratch `.mjs` module, then exercised with `node --test` (Node 22). Additions made for testing only: the store takes its seed data as constructor arguments instead of using the `globalThis` singleton, an instrumentation counter records whether `runSerialized` was ever entered while the same key was busy, and the simulation's 30 ms stagger was made a parameter (default 30) so C7 could set it to 0.
- Result: 11 checks, 11 passing after C7 was corrected from its wrong initial hypothesis.
- Because these are transcriptions, they prove properties of the logic, not of the Next.js runtime (for example, they do not exercise route handlers, Zod, or `globalThis` sharing across hot reloads).

## Scope note (honesty cap)

The documentation set was asked to grow roughly five- to seven-fold. It has grown to roughly three times its original length (about 5,100 to 15,600 words). That is the cap that grounded material supports for this codebase: the app has five API routes, one service with three lifecycle methods, and a 20-line serialization primitive. Every additional paragraph would have had to restate the same lines or drift into generic distributed-locking theory that this code does not demonstrate. The expansion therefore concentrates on line-referenced traces, verified corrections to earlier claims, and the executed checks above.
