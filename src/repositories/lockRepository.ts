/*
 * What this file does:
 * Encapsulates all lock persistence semantics, including serialized updates per scope and optimistic version checks.
 * What calls it:
 * `src/services/lockService.ts` and `src/services/dashboardService.ts`.
 * What it calls:
 * `src/lib/db/storeSingleton.ts`.
 * One thing a junior engineer would likely get wrong:
 * Splitting the read and write steps across callers so version checks and expiry checks no longer happen atomically.
 */

import type { LockMode, LockRecord, LockScopeType } from "@/domain/locks/types";
import { store } from "@/lib/db/storeSingleton";
import { createId } from "@/lib/utils/id";

interface AcquireMutationInput {
  scopeKey: string;
  scopeType: LockScopeType;
  scopeId: string;
  resourceLabel: string;
  mode: LockMode;
  ownerUserId: string;
  ownerService: string;
  leaseExpiresAt: string;
}

export class LockRepository {
  list(): LockRecord[] {
    return store
      .listLocks()
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt));
  }

  getById(lockId: string): LockRecord | null {
    return store.getLockById(lockId);
  }

  getByScopeKey(scopeKey: string): LockRecord | null {
    return store.getLockByScope(scopeKey);
  }

  save(lock: LockRecord): LockRecord {
    return store.saveLock(lock);
  }

  async mutateScope<T>(scopeKey: string, operation: () => Promise<T> | T): Promise<T> {
    return store.runSerialized(scopeKey, operation);
  }

  async acquireOptimistically(
    expectedVersion: number,
    input: AcquireMutationInput
  ): Promise<{ ok: boolean; lock?: LockRecord; reason?: "VERSION_CONFLICT" | "LOCK_HELD" }> {
    return this.mutateScope(input.scopeKey, () => {
      const existing = this.getByScopeKey(input.scopeKey);

      // ⚠️ SENIOR NOTE: Optimistic locking only works if the compare-and-swap happens against the freshest version inside one atomic section.
      if (existing && existing.version !== expectedVersion) {
        return { ok: false, reason: "VERSION_CONFLICT" as const };
      }

      if (existing && existing.state === "ACTIVE") {
        return { ok: false, reason: "LOCK_HELD" as const };
      }

      return { ok: true, lock: this.upsertAcquiredLock(existing, input) };
    });
  }

  async acquirePessimistically(
    input: AcquireMutationInput
  ): Promise<{ ok: boolean; lock?: LockRecord; reason?: "LOCK_HELD" }> {
    return this.mutateScope(input.scopeKey, () => {
      const existing = this.getByScopeKey(input.scopeKey);

      if (existing && existing.state === "ACTIVE") {
        return { ok: false, reason: "LOCK_HELD" as const };
      }

      return { ok: true, lock: this.upsertAcquiredLock(existing, input) };
    });
  }

  expireLocks(now: Date): LockRecord[] {
    const expired: LockRecord[] = [];

    for (const lock of this.list()) {
      if (lock.state === "ACTIVE" && new Date(lock.leaseExpiresAt).getTime() <= now.getTime()) {
        const updated = this.save({
          ...lock,
          state: "EXPIRED",
          version: lock.version + 1,
          updatedAt: now.toISOString()
        });
        expired.push(updated);
      }
    }

    return expired;
  }

  private upsertAcquiredLock(existing: LockRecord | null, input: AcquireMutationInput): LockRecord {
    const nowIso = new Date().toISOString();

    const lock: LockRecord = {
      id: existing?.id ?? createId("lock"),
      scopeKey: input.scopeKey,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      resourceLabel: input.resourceLabel,
      mode: input.mode,
      state: "ACTIVE",
      ownerUserId: input.ownerUserId,
      ownerToken: createId("lease"),
      ownerService: input.ownerService,
      acquisitionCount: (existing?.acquisitionCount ?? 0) + 1,
      contentionCount: existing?.contentionCount ?? 0,
      version: (existing?.version ?? 0) + 1,
      leaseExpiresAt: input.leaseExpiresAt,
      lastAcquiredAt: nowIso,
      lastReleasedAt: existing?.lastReleasedAt ?? null,
      createdAt: existing?.createdAt ?? nowIso,
      updatedAt: nowIso
    };

    // ⚠️ SENIOR NOTE: This row is unique by `scopeKey`; if that uniqueness drifts in a real DB, two services can both "win".
    return this.save(lock);
  }
}
