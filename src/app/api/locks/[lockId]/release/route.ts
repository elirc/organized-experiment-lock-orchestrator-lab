/*
 * What this file does:
 * Releases a lock if the caller owns it or is an admin performing an override.
 * What calls it:
 * `src/hooks/useLockActions.ts`.
 * What it calls:
 * `src/lib/http/routeContext.ts`, `src/services/lockService.ts`, and release schemas.
 * One thing a junior engineer would likely get wrong:
 * Putting the admin override in the UI only and forgetting the server still has to enforce it.
 */

import { createRouteContext, errorToResponse } from "@/lib/http/routeContext";
import { statusForLockFailure } from "@/lib/http/lockApiResponse";
import { lockIdParamsSchema, releaseLockSchema } from "@/lib/validation/lockSchemas";
import { LockService } from "@/services/lockService";

export async function POST(
  request: Request,
  context: { params: Promise<{ lockId: string }> }
): Promise<Response> {
  try {
    const { session } = createRouteContext(request, "locks:write");
    const params = lockIdParamsSchema.parse(await context.params);
    // ⚠️ SENIOR NOTE: Admin override is enforced in the service, not implied by the route existing.
    const input = releaseLockSchema.parse(await request.json());
    const result = await new LockService().releaseLock(session, params.lockId, input);

    if (!result.ok && result.failure) {
      return Response.json(result, { status: statusForLockFailure(result.failure) });
    }

    return Response.json(result);
  } catch (error) {
    return errorToResponse(error);
  }
}
