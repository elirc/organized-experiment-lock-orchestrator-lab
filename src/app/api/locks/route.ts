/*
 * What this file does:
 * Serves the lock dashboard read model and accepts lock acquisition requests.
 * What calls it:
 * `src/hooks/useLockDashboard.ts` and `src/hooks/useLockActions.ts`.
 * What it calls:
 * `src/lib/http/routeContext.ts`, Zod schemas, and lock/dashboard services.
 * One thing a junior engineer would likely get wrong:
 * Mixing query parsing, auth, and service transitions together until the route becomes the real business layer.
 */

import { DashboardService } from "@/services/dashboardService";
import { LockService } from "@/services/lockService";
import { createRouteContext, errorToResponse } from "@/lib/http/routeContext";
import { statusForLockFailure } from "@/lib/http/lockApiResponse";
import { acquireLockSchema, listLocksQuerySchema } from "@/lib/validation/lockSchemas";

export async function GET(request: Request): Promise<Response> {
  try {
    const { session } = createRouteContext(request, "locks:read");
    const url = new URL(request.url);
    const query = listLocksQuerySchema.parse({
      includeReleased: url.searchParams.get("includeReleased") ?? undefined
    });

    const payload = new DashboardService().getDashboard(session, query.includeReleased);
    return Response.json(payload);
  } catch (error) {
    return errorToResponse(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  try {
    const { session } = createRouteContext(request, "locks:write");
    // ⚠️ SENIOR NOTE: Parse before calling the service so bad payloads fail as 400s instead of becoming accidental state-machine inputs.
    const input = acquireLockSchema.parse(await request.json());
    const result = await new LockService().acquireLock(session, input);

    if (!result.ok && result.failure) {
      return Response.json(result, { status: statusForLockFailure(result.failure) });
    }

    return Response.json(result, { status: 201 });
  } catch (error) {
    return errorToResponse(error);
  }
}
