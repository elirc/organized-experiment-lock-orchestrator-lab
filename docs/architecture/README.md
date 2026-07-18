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
- Repositories do not decide whether a transition is allowed. They only persist the transition once the service layer has decided it is legal.
- The mock store exists so the project stays source-first and learnable without needing an actual Redis or Postgres install, but the code shape still mirrors a production app.
