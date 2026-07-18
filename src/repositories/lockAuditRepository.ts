/*
 * What this file does:
 * Persists and reads lock audit events.
 * What calls it:
 * `src/services/lockService.ts`, `src/services/simulationService.ts`, and dashboard queries.
 * What it calls:
 * `src/lib/db/storeSingleton.ts` and ID helpers.
 * One thing a junior engineer would likely get wrong:
 * Treating audit events as optional debug logs instead of a first-class operational record.
 */

import type { AuditEventType, LockAuditEvent } from "@/domain/locks/types";
import { store } from "@/lib/db/storeSingleton";
import { createId } from "@/lib/utils/id";

export class LockAuditRepository {
  create(input: {
    lockId: string;
    actorUserId: string;
    eventType: AuditEventType;
    summary: string;
    metadata: Record<string, unknown>;
  }): LockAuditEvent {
    // ⚠️ SENIOR NOTE: Audit events should be appended from the same backend transition that changed the lock, or timelines drift from reality.
    return store.appendAuditEvent({
      id: createId("audit"),
      createdAt: new Date().toISOString(),
      ...input
    });
  }

  listRecent(limit = 20): LockAuditEvent[] {
    return store.listAuditEvents(limit);
  }
}
