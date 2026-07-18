/*
 * What this file does:
 * Resolves a demo session from request headers and returns a user plus calculated permissions.
 * What calls it:
 * `src/lib/http/routeContext.ts` and session routes.
 * What it calls:
 * `src/repositories/userRepository.ts` and `src/lib/auth/permissions.ts`.
 * One thing a junior engineer would likely get wrong:
 * Trusting a client-provided role header instead of resolving the user server-side and deriving permissions there.
 */

import type { Session } from "@/domain/locks/types";
import { permissionsForRole } from "@/lib/auth/permissions";
import { UserRepository } from "@/repositories/userRepository";

const DEFAULT_ACTOR_ID = "user_ops_olivia";

export class AuthenticationError extends Error {
  readonly status = 401;

  constructor(message: string) {
    super(message);
    this.name = "AuthenticationError";
  }
}

export function resolveSession(request: Request, userRepository = new UserRepository()): Session {
  const actorId = request.headers.get("x-demo-user-id") ?? DEFAULT_ACTOR_ID;
  const user = userRepository.getById(actorId);

  // ⚠️ SENIOR NOTE: The header only selects a demo actor ID; role and permission data must always be resolved server-side from stored user data.
  if (!user) {
    throw new AuthenticationError(`Unknown demo actor '${actorId}'.`);
  }

  return {
    user,
    permissions: permissionsForRole(user.role)
  };
}
