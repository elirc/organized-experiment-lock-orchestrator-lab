# Architecture Overview

This project is a backend-heavy Next.js application that teaches distributed locking through a realistic web product shape. The request boundary lives in `src/app/api`, lock lifecycle rules live in `src/services`, persistence behavior is isolated in `src/repositories`, and the dashboard UI in `src/components/dashboard` stays focused on form state and rendering rather than business rules.

Top-level layers:

- `src/app`
  Example: `src/app/api/locks/route.ts` is the REST boundary for listing locks and acquiring a new one.
- `src/components/dashboard`
  Example: `src/components/dashboard/LockDashboard.tsx` composes the page, actor switching, and query/mutation hooks.
- `src/hooks`
  Example: `src/hooks/useLockActions.ts` translates button clicks into `POST /api/...` calls and cache invalidation.
- `src/lib/auth`
  Example: `src/lib/auth/session.ts` resolves the acting user from `x-demo-user-id` and derives permissions.
- `src/lib/http`
  Example: `src/lib/http/routeContext.ts` creates an authenticated route context and rejects unauthorized callers before service logic runs.
- `src/lib/validation`
  Example: `src/lib/validation/lockSchemas.ts` owns the Zod validation boundary for lock acquisition, renewal, and release payloads.
- `src/services`
  Example: `src/services/lockService.ts` owns acquisition, renewal, release, conflict fallback, and lease expiry.
- `src/repositories`
  Example: `src/repositories/lockRepository.ts` hides the persistence mechanics, including scope-serialized updates and optimistic version checks.
- `src/lib/db`
  Example: `src/lib/db/mockStore.ts` is the placeholder data store that mimics a DB transaction boundary for the learning project.
- `prisma`
  Example: `prisma/schema.prisma` describes the production-shaped Postgres/Prisma schema that the in-memory repositories emulate.

Why these boundaries matter:

- The UI does not enforce permissions. It only reflects them. Server checks happen in `src/lib/http/routeContext.ts` and `src/services/lockService.ts`.
- Route handlers do not own business rules. They parse, authorize, and delegate to `DashboardService` or `LockService`.
- Repositories are *meant* to only persist transitions the service has approved, but that is not fully true here (corrected after a code read): `LockRepository.acquireOptimistically()` and `acquirePessimistically()` make the final `VERSION_CONFLICT` / `LOCK_HELD` decision inside the serialized section (`src/repositories/lockRepository.ts:58-64` and `:76-78`), and `LockRepository.expireLocks()` decides which rows become `EXPIRED` (`src/repositories/lockRepository.ts:84-100`). The service makes a *pre*-decision with `canReacquire()` (`src/services/lockService.ts:47`); the repository makes the *authoritative* one. That split is deliberate for acquire (it is what makes the check atomic) but it means "the service owns legality" is only half the story.
- The mock store exists so the project stays source-first and learnable without needing an actual Redis or Postgres install, but the code shape still mirrors a production app.

## What is real and what is simulated

Read this table before trusting any claim in the other docs. Every row was checked against the source.

| Concern | What the code actually does | Evidence |
| --- | --- | --- |
| Persistence | A `Map`-backed `MockStore` held on `globalThis`. Prisma is listed as a dependency and `prisma/schema.prisma` exists, but no file imports `@prisma/client`. | `src/lib/db/storeSingleton.ts:18-22`, `prisma/schema.prisma:1-6` |
| Atomic acquire | Per-scope promise chain (`runSerialized`) wraps the final check-and-write. | `src/lib/db/mockStore.ts:64-84`, `src/repositories/lockRepository.ts:46-82` |
| Renew / release / expiry atomicity | Not wrapped in `runSerialized`. They are safe in-process only because each method contains no `await` between its read and its write (plain synchronous code). | `src/services/lockService.ts:124-178`, `:180-238`, `src/repositories/lockRepository.ts:84-100` |
| Lease expiry | Lazy. A lease becomes `EXPIRED` only when some service method calls `expireActiveLocks()`. No timer, no sweeper route. | `src/services/lockService.ts:34`, `:42`, `:126`, `:182`, `:240-254` |
| Clock | The Node process clock (`new Date()`) for both writing and comparing `leaseExpiresAt`. | `src/services/lockService.ts:41`, `:51`; `src/repositories/lockRepository.ts:88` |
| Fencing token | `ownerToken` is generated on every acquire and never read by any code path. | `src/repositories/lockRepository.ts:114`; grep for `ownerToken` finds only the type, the seed, and this write |
| `STALE` state | Declared, rendered with a colour, counted in the summary, never assigned. | `src/domain/locks/types.ts:19`, `src/components/dashboard/LocksTable.tsx:15`, `src/services/dashboardService.ts:32` |
| `locks:force_release` | Granted to `ADMIN`, never checked. Admin override is a raw role-string comparison. | `src/lib/auth/permissions.ts:15`, `src/services/lockService.ts:139`, `:195` |
| Fallback actions (`RETRY` / `QUEUE` / `READ_ONLY`) | Validated and echoed back in the failure payload. Nothing retries, queues, or switches to read-only. | `src/lib/validation/lockSchemas.ts:24`, `src/services/lockService.ts:103`, `:265` |
| Authentication | A request header (`x-demo-user-id`) chooses the actor; a missing header silently becomes `user_ops_olivia` (OPERATOR). | `src/lib/auth/session.ts:16`, `:28` |

## Process model: why the singleton matters

`src/lib/db/storeSingleton.ts:18` exports `globalThis.__lockLabStore ?? new MockStore()`. Every repository imports that one `store`, so every route handler running in the same Node.js process sees the same maps and the same `scopeChains`. Three consequences follow, none of which are visible from the route files:

1. **Hot reload keeps state.** Because the instance hangs off `globalThis` (`src/lib/db/storeSingleton.ts:20-22`), editing a file in `next dev` re-evaluates modules but reuses the existing store. Locks you acquired before the edit are still there after it.
2. **The lock is only as wide as one process.** If this app ran as two Node processes (two containers, two serverless instances, or `next start` behind a load balancer), each process would have its own `MockStore`, its own `scopeChains`, and would happily grant the same `scopeKey` to two callers. Nothing in the code detects this. The `@unique` on `scopeKey` in `prisma/schema.prisma:55` is the production answer, but it is not wired in.
3. **The seed is time-bombed.** `src/lib/db/mockData.ts:16` captures `now` once at module load and the seeded `JOB:inventory-sync-nightly` lease expires at `addSeconds(now, 45)` (`src/lib/db/mockData.ts:71`). `resetForTests()` (`src/lib/db/mockStore.ts:86-104`) re-copies that same timestamp, so the seed is `ACTIVE` only during the first 45 seconds of process life. After that, the first service call marks it `EXPIRED` and writes a `LOCK_EXPIRED` audit event. If you open the dashboard a minute after `npm run dev`, the "live" seed lock is already gone; this is expected behaviour, not a bug in your browser.

## Where the layers leak (verified)

These are the places where the clean layering described above does not hold. Each one is cross-referenced from the doc where it matters most.

- **Reads write.** `GET /api/locks` is a read endpoint, but `DashboardService.getDashboard()` calls `LockService.listLocks()` (`src/services/dashboardService.ts:27`), which calls `expireActiveLocks()` (`src/services/lockService.ts:34`), which saves rows and appends audit events. A viewer refreshing the page is the most common way a lease actually expires. See `docs/architecture/request-lifecycle.md`.
- **Validation errors are 500s, not 400s.** The route comment at `src/app/api/locks/route.ts:36` says bad payloads "fail as 400s". They do not: `acquireLockSchema.parse()` throws a `ZodError`, and `errorToResponse()` (`src/lib/http/routeContext.ts:31-41`) only maps `AuthorizationError`, `AuthenticationError`, or errors with a numeric `status` field. `ZodError` has none of those, so it falls through to `{ message: "Unexpected server error." }` with status `500`. The same applies to malformed JSON (`request.json()` throws a `SyntaxError`).
- **The browser never sees the structured failure.** Lock-domain failures are returned as `{ ok: false, failure: {...} }` with status 403/404/409 (`src/app/api/locks/route.ts:40-42`). `apiClient()` throws on any non-2xx and reads only `payload.message` (`src/lib/http/apiClient.ts:38-40`). The failure object has no top-level `message`, so the dashboard shows the generic "Request failed." for every conflict, ownership rejection, and expired-lease error. `retryAfterMs` and `fallbackAction` never reach the UI.
- **The simulation acts as other users.** `SimulationService.run()` builds sessions from `listOperators()` (`src/services/simulationService.ts:31`, `:43`). The audit trail attributes those acquisitions and releases to Alex, Olivia, Pavel and Nina regardless of who pressed the button; the caller's identity is not recorded anywhere (the `LOCK_SIMULATION` event type declared at `src/domain/locks/types.ts:29` is never emitted).

## How to use the rest of the docs

- `docs/architecture/request-lifecycle.md` — line-referenced request traces, including what the browser actually receives.
- `docs/architecture/auth-and-permissions.md` — the auth model, including the parts that are demo-only and would be vulnerabilities in production.
- `docs/architecture/domain-model.md` — every field of `LockRecord`, who writes it, and who reads it.
- `docs/learning/guided-reading-path.md` — reading order plus the Goal/Check exercise ladder and the record of which checks were actually run.
