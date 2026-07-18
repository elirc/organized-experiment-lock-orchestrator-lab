/*
 * What this file does:
 * Creates route context with authenticated session data and enforces permissions before service logic runs.
 * What calls it:
 * All API route handlers in `src/app/api`.
 * What it calls:
 * `src/lib/auth/session.ts` and `src/lib/auth/permissions.ts`.
 * One thing a junior engineer would likely get wrong:
 * Doing auth after body parsing or service calls, which wastes work and can leak side effects before rejection.
 */

import type { Permission, Session } from "@/domain/locks/types";
import { AuthorizationError, assertPermission } from "@/lib/auth/permissions";
import { AuthenticationError, resolveSession } from "@/lib/auth/session";

export interface RouteContext {
  session: Session;
}

export function createRouteContext(request: Request, permission?: Permission): RouteContext {
  const session = resolveSession(request);

  if (permission) {
    // ⚠️ SENIOR NOTE: Rejecting here prevents expensive parsing or service work from running under an unauthorized request.
    assertPermission(session.user.role, permission);
  }

  return { session };
}

export function errorToResponse(error: unknown): Response {
  if (error instanceof AuthorizationError || error instanceof AuthenticationError) {
    return Response.json({ message: error.message }, { status: error.status });
  }

  if (error instanceof Error && "status" in error && typeof error.status === "number") {
    return Response.json({ message: error.message }, { status: error.status });
  }

  return Response.json({ message: "Unexpected server error." }, { status: 500 });
}
