/*
 * What this file does:
 * Maps lock-domain failures to HTTP statuses so route handlers stay consistent.
 * What calls it:
 * Lock API routes under `src/app/api/locks`.
 * What it calls:
 * Shared domain types.
 * One thing a junior engineer would likely get wrong:
 * Returning 200 for conflicts, which makes retries and operational alerting harder downstream.
 */

import type { LockActionFailure } from "@/domain/locks/types";

export function statusForLockFailure(failure: LockActionFailure): number {
  switch (failure.code) {
    case "LOCK_NOT_FOUND":
      return 404;
    case "LOCK_NOT_OWNER":
      return 403;
    case "LOCK_HELD":
    case "LOCK_EXPIRED":
    case "LOCK_VERSION_CONFLICT":
    case "INVALID_TRANSITION":
    case "LOCK_NOT_ACTIVE":
      return 409;
    default:
      return 400;
  }
}
