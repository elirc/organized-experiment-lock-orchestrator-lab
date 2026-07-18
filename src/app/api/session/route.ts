/*
 * What this file does:
 * Returns the resolved demo session and the list of available demo actors for the UI.
 * What calls it:
 * `src/hooks/useLockDashboard.ts`.
 * What it calls:
 * `src/lib/http/routeContext.ts` and `src/repositories/userRepository.ts`.
 * One thing a junior engineer would likely get wrong:
 * Returning client-supplied role data directly instead of the server-resolved session object.
 */

import { createRouteContext, errorToResponse } from "@/lib/http/routeContext";
import { UserRepository } from "@/repositories/userRepository";

export async function GET(request: Request): Promise<Response> {
  try {
    const { session } = createRouteContext(request);
    // ⚠️ SENIOR NOTE: Even a lightweight session endpoint should return server-resolved identity, not echo client claims.
    const users = new UserRepository().list();
    return Response.json({ actor: session, availableActors: users });
  } catch (error) {
    return errorToResponse(error);
  }
}
