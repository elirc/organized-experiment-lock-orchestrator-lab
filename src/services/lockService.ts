/*
 * What this file does:
 * Owns the lock lifecycle: acquire, renew, release, expiry cleanup, and conflict fallback behavior.
 * What calls it:
 * API routes in `src/app/api/locks` and the simulation service.
 * What it calls:
 * `src/repositories/lockRepository.ts`, `src/repositories/lockAuditRepository.ts`, and `src/services/lockStateMachine.ts`.
 * One thing a junior engineer would likely get wrong:
 * Letting routes mutate lock rows directly instead of forcing every transition through a service with invariants.
 */

import type {
  AcquireLockInput,
  LockActionResponse,
  LockRecord,
  ReleaseLockInput,
  RenewLockInput,
  Session
} from "@/domain/locks/types";
import { buildScopeKey } from "@/domain/locks/types";
import { LockAuditRepository } from "@/repositories/lockAuditRepository";
import { LockRepository } from "@/repositories/lockRepository";
import { canReacquire, canRelease, canRenew } from "@/services/lockStateMachine";
import { addSeconds } from "@/lib/utils/time";

export class LockService {
  constructor(
    private readonly lockRepository = new LockRepository(),
    private readonly auditRepository = new LockAuditRepository()
  ) {}

  listLocks(includeReleased = false): LockRecord[] {
    const now = new Date();
    this.expireActiveLocks(now);

    const locks = this.lockRepository.list();
    return includeReleased ? locks : locks.filter((lock) => lock.state !== "RELEASED");
  }

  async acquireLock(session: Session, input: AcquireLockInput): Promise<LockActionResponse> {
    const now = new Date();
    this.expireActiveLocks(now);

    const scopeKey = buildScopeKey(input.scopeType, input.scopeId);
    const existing = this.lockRepository.getByScopeKey(scopeKey);

    if (!canReacquire(existing)) {
      return this.conflictResponse(existing, input.fallbackAction);
    }

    const leaseExpiresAt = addSeconds(now, input.leaseDurationSeconds);
    const mutation =
      input.mode === "OPTIMISTIC"
        ? await this.lockRepository.acquireOptimistically(existing?.version ?? 0, {
            scopeKey,
            scopeType: input.scopeType,
            scopeId: input.scopeId,
            resourceLabel: input.resourceLabel,
            mode: input.mode,
            ownerUserId: session.user.id,
            ownerService: session.user.serviceName,
            leaseExpiresAt
          })
        : await this.lockRepository.acquirePessimistically({
            scopeKey,
            scopeType: input.scopeType,
            scopeId: input.scopeId,
            resourceLabel: input.resourceLabel,
            mode: input.mode,
            ownerUserId: session.user.id,
            ownerService: session.user.serviceName,
            leaseExpiresAt
          });

    if (!mutation.ok || !mutation.lock) {
      const latest = this.lockRepository.getByScopeKey(scopeKey);

      if (latest) {
        // ⚠️ SENIOR NOTE: Contention metrics need to move with the same hot path as conflicts, or ops dashboards will under-report real pain.
        latest.contentionCount += 1;
        latest.updatedAt = new Date().toISOString();
        this.lockRepository.save(latest);
      }

      this.auditRepository.create({
        lockId: latest?.id ?? "unknown",
        actorUserId: session.user.id,
        eventType: "LOCK_CONFLICT",
        summary: `${session.user.displayName} hit a ${mutation.reason?.toLowerCase()} while acquiring ${scopeKey}.`,
        metadata: {
          scopeKey,
          reason: mutation.reason
        }
      });

      return mutation.reason === "VERSION_CONFLICT"
        ? {
            ok: false,
            failure: {
              code: "LOCK_VERSION_CONFLICT",
              message: `Version conflict while acquiring ${scopeKey}. Retry with a fresh read.`,
              retryAfterMs: 250,
              fallbackAction: input.fallbackAction
            }
          }
        : this.conflictResponse(latest, input.fallbackAction);
    }

    this.auditRepository.create({
      lockId: mutation.lock.id,
      actorUserId: session.user.id,
      eventType: "LOCK_ACQUIRED",
      summary: `${session.user.displayName} acquired ${scopeKey} using ${input.mode.toLowerCase()} mode.`,
      metadata: {
        scopeKey,
        leaseExpiresAt,
        mode: input.mode
      }
    });

    return { ok: true, lock: mutation.lock };
  }

  async renewLock(session: Session, lockId: string, input: RenewLockInput): Promise<LockActionResponse> {
    const now = new Date();
    this.expireActiveLocks(now);
    const lock = this.lockRepository.getById(lockId);

    if (!lock) {
      return {
        ok: false,
        failure: {
          code: "LOCK_NOT_FOUND",
          message: `Lock ${lockId} was not found.`
        }
      };
    }

    if (lock.ownerUserId !== session.user.id && session.user.role !== "ADMIN") {
      return {
        ok: false,
        failure: {
          code: "LOCK_NOT_OWNER",
          message: `Only ${lock.ownerService} or an admin can renew this lock.`,
          ownerDisplayName: lock.ownerUserId
        }
      };
    }

    if (!canRenew(lock)) {
      return {
        ok: false,
        failure: {
          code: lock.state === "EXPIRED" ? "LOCK_EXPIRED" : "INVALID_TRANSITION",
          message: `Cannot renew a ${lock.state.toLowerCase()} lock.`
        }
      };
    }

    const updated = this.lockRepository.save({
      ...lock,
      leaseExpiresAt: addSeconds(now, input.leaseDurationSeconds),
      version: lock.version + 1,
      updatedAt: now.toISOString()
    });

    this.auditRepository.create({
      lockId: updated.id,
      actorUserId: session.user.id,
      eventType: "LOCK_RENEWED",
      summary: `${session.user.displayName} renewed ${updated.scopeKey}.`,
      metadata: {
        leaseExpiresAt: updated.leaseExpiresAt
      }
    });

    return { ok: true, lock: updated };
  }

  async releaseLock(session: Session, lockId: string, input: ReleaseLockInput): Promise<LockActionResponse> {
    const now = new Date();
    this.expireActiveLocks(now);
    const lock = this.lockRepository.getById(lockId);

    if (!lock) {
      return {
        ok: false,
        failure: {
          code: "LOCK_NOT_FOUND",
          message: `Lock ${lockId} was not found.`
        }
      };
    }

    const isAdminOverride = session.user.role === "ADMIN";

    if (lock.ownerUserId !== session.user.id && !isAdminOverride) {
      return {
        ok: false,
        failure: {
          code: "LOCK_NOT_OWNER",
          message: `Only ${lock.ownerService} or an admin can release this lock.`,
          ownerDisplayName: lock.ownerUserId
        }
      };
    }

    if (!canRelease(lock)) {
      return {
        ok: false,
        failure: {
          code: lock.state === "EXPIRED" ? "LOCK_EXPIRED" : "INVALID_TRANSITION",
          message: `Cannot release a ${lock.state.toLowerCase()} lock.`
        }
      };
    }

    const updated = this.lockRepository.save({
      ...lock,
      state: "RELEASED",
      version: lock.version + 1,
      updatedAt: now.toISOString(),
      lastReleasedAt: now.toISOString()
    });

    this.auditRepository.create({
      lockId: updated.id,
      actorUserId: session.user.id,
      eventType: "LOCK_RELEASED",
      summary: `${session.user.displayName} released ${updated.scopeKey}.`,
      metadata: {
        reason: input.reason,
        adminOverride: isAdminOverride
      }
    });

    return { ok: true, lock: updated };
  }

  private expireActiveLocks(now: Date): void {
    const expired = this.lockRepository.expireLocks(now);

    for (const lock of expired) {
      this.auditRepository.create({
        lockId: lock.id,
        actorUserId: lock.ownerUserId,
        eventType: "LOCK_EXPIRED",
        summary: `${lock.scopeKey} expired because the lease was not renewed in time.`,
        metadata: {
          leaseExpiresAt: lock.leaseExpiresAt
        }
      });
    }
  }

  private conflictResponse(lock: LockRecord | null, fallbackAction: AcquireLockInput["fallbackAction"]): LockActionResponse {
    return {
      ok: false,
      failure: {
        code: "LOCK_HELD",
        message: lock
          ? `${lock.scopeKey} is currently owned by ${lock.ownerService}.`
          : "The lock is currently unavailable.",
        retryAfterMs: 500,
        fallbackAction,
        ownerDisplayName: lock?.ownerUserId
      }
    };
  }
}
