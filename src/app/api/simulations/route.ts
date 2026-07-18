/*
 * What this file does:
 * Runs the concurrent-request simulation used by the dashboard.
 * What calls it:
 * `src/hooks/useLockActions.ts`.
 * What it calls:
 * `src/lib/http/routeContext.ts`, `src/lib/validation/simulationSchemas.ts`, and `src/services/simulationService.ts`.
 * One thing a junior engineer would likely get wrong:
 * Exposing a concurrency simulation route without permission checks or input limits.
 */

import { createRouteContext, errorToResponse } from "@/lib/http/routeContext";
import { runSimulationSchema } from "@/lib/validation/simulationSchemas";
import { SimulationService } from "@/services/simulationService";

export async function POST(request: Request): Promise<Response> {
  try {
    const { session } = createRouteContext(request, "locks:simulate");
    // ⚠️ SENIOR NOTE: Simulations are operationally expensive enough that they deserve their own permission instead of piggybacking on generic write access.
    const input = runSimulationSchema.parse(await request.json());
    const payload = await new SimulationService().run(session, input);
    return Response.json(payload, { status: 201 });
  } catch (error) {
    return errorToResponse(error);
  }
}
