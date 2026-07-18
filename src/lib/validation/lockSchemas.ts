/*
 * What this file does:
 * Defines the Zod boundary for lock acquisition, renewal, release, and query inputs.
 * What calls it:
 * Lock API routes and validation tests.
 * What it calls:
 * `zod`.
 * One thing a junior engineer would likely get wrong:
 * Validating that fields exist but not constraining lease length or text size, which invites invalid lock semantics.
 */

import { z } from "zod";

export const lockIdParamsSchema = z.object({
  lockId: z.string().min(1)
});

export const acquireLockSchema = z.object({
  scopeType: z.enum(["RESOURCE", "USER", "JOB"]),
  scopeId: z.string().trim().min(2).max(80),
  resourceLabel: z.string().trim().min(3).max(120),
  mode: z.enum(["OPTIMISTIC", "PESSIMISTIC"]),
  leaseDurationSeconds: z.number().int().min(5).max(300),
  fallbackAction: z.enum(["RETRY", "QUEUE", "READ_ONLY"])
});

// This refinement keeps the UI flexible while stopping nonsense labels from being used as operational identifiers.
export const releaseLockSchema = z.object({
  // ⚠️ SENIOR NOTE: Free-form operational reasons are useful, but they still need bounds so logs cannot become a garbage chute.
  reason: z.string().trim().min(5).max(140)
});

export const renewLockSchema = z.object({
  leaseDurationSeconds: z.number().int().min(5).max(300)
});

export const listLocksQuerySchema = z.object({
  includeReleased: z
    .string()
    .optional()
    .transform((value) => value === "true")
});
