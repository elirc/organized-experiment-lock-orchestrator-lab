/*
 * What this file does:
 * Renews an existing lock lease.
 * What calls it:
 * `src/hooks/useLockActions.ts`.
 * What it calls:
 * `src/lib/http/routeContext.ts`, `src/services/lockService.ts`, and renewal schemas.
 * One thing a junior engineer would likely get wrong:
 * Trusting the client to renew any lock without re-checking ownership on the server.
 */

import { createRouteContext, errorToResponse } from "@/lib/http/routeContext";
import { statusForLockFailure } from "@/lib/http/lockApiResponse";
import { lockIdParamsSchema, renewLockSchema } from "@/lib/validation/lockSchemas";
import { LockService } from "@/services/lockService";

export async function POST(
  request: Request,
  context: { params: Promise<{ lockId: string }> }
): Promise<Response> {
  try {
    const { session } = createRouteContext(request, "locks:write");
    const params = lockIdParamsSchema.parse(await context.params);
    // ⚠️ SENIOR NOTE: Route params are user input too; they need validation before they become repository keys.
    const input = renewLockSchema.parse(await request.json());
    const result = await new LockService().renewLock(session, params.lockId, input);

    if (!result.ok && result.failure) {
      return Response.json(result, { status: statusForLockFailure(result.failure) });
    }

    return Response.json(result);
  } catch (error) {
    return errorToResponse(error);
  }
}
