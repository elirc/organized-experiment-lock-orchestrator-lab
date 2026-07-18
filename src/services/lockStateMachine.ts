/*
 * What this file does:
 * Defines allowed lock state transitions so services reject invalid renew and release operations consistently.
 * What calls it:
 * `src/services/lockService.ts` and tests.
 * What it calls:
 * Shared lock domain types.
 * One thing a junior engineer would likely get wrong:
 * Hard-coding state checks inline in multiple service methods until transitions diverge.
 */

import type { LockRecord } from "@/domain/locks/types";

export function canRenew(lock: LockRecord): boolean {
  // ⚠️ SENIOR NOTE: Keeping transition rules as pure functions makes it much easier to spot invalid state growth during reviews.
  return lock.state === "ACTIVE";
}

export function canRelease(lock: LockRecord): boolean {
  return lock.state === "ACTIVE";
}

export function canReacquire(lock: LockRecord | null): boolean {
  return !lock || lock.state !== "ACTIVE";
}
