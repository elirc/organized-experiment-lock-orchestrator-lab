/*
 * What this file does:
 * Builds the dashboard response shape by combining session data, current locks, audit events, and summary metrics.
 * What calls it:
 * `src/app/api/locks/route.ts`.
 * What it calls:
 * `src/services/lockService.ts`, `src/repositories/lockAuditRepository.ts`, and `src/repositories/userRepository.ts`.
 * One thing a junior engineer would likely get wrong:
 * Computing summary metrics in the React layer instead of keeping operational read models on the server.
 */

import type { LocksDashboardResponse, Session } from "@/domain/locks/types";
import { expiresWithin } from "@/lib/utils/time";
import { LockAuditRepository } from "@/repositories/lockAuditRepository";
import { UserRepository } from "@/repositories/userRepository";
import { LockService } from "@/services/lockService";

export class DashboardService {
  constructor(
    private readonly lockService = new LockService(),
    private readonly auditRepository = new LockAuditRepository(),
    private readonly userRepository = new UserRepository()
  ) {}

  getDashboard(session: Session, includeReleased = false): LocksDashboardResponse {
    const now = new Date();
    const locks = this.lockService.listLocks(includeReleased);
    const events = this.auditRepository.listRecent(24);
    // ⚠️ SENIOR NOTE: Summary metrics belong on the server so every client sees the same operational truth from the same filtered data set.
    const summary = {
      activeLocks: locks.filter((lock) => lock.state === "ACTIVE").length,
      staleLocks: locks.filter((lock) => lock.state === "STALE" || lock.state === "EXPIRED").length,
      expiringSoon: locks.filter(
        (lock) => lock.state === "ACTIVE" && expiresWithin(lock.leaseExpiresAt, 15_000, now)
      ).length,
      recentConflicts: events.filter((event) => event.eventType === "LOCK_CONFLICT").length
    };

    return {
      actor: session,
      locks,
      events,
      summary,
      availableActors: this.userRepository.list()
    };
  }
}
