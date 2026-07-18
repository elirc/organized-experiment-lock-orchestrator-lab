/*
 * What this file does:
 * Validates the inputs for the concurrent lock simulation endpoint.
 * What calls it:
 * `src/app/api/simulations/route.ts` and simulation tests.
 * What it calls:
 * `zod`.
 * One thing a junior engineer would likely get wrong:
 * Allowing unbounded request counts and hold times, which turns a demo endpoint into an accidental denial-of-service tool.
 */

import { z } from "zod";

export const runSimulationSchema = z.object({
  scopeType: z.enum(["RESOURCE", "USER", "JOB"]),
  scopeId: z.string().trim().min(2).max(80),
  resourceLabel: z.string().trim().min(3).max(120),
  mode: z.enum(["OPTIMISTIC", "PESSIMISTIC"]),
  requestCount: z.number().int().min(2).max(12),
  // ⚠️ SENIOR NOTE: Simulation endpoints are still write-like workload generators, so upper bounds are part of operational safety.
  holdDurationMs: z.number().int().min(50).max(2_000),
  leaseDurationSeconds: z.number().int().min(5).max(180)
});
