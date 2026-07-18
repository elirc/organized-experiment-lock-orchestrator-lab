/*
 * What this file does:
 * Holds the in-memory data store and provides scope-serialized execution that mimics a DB transaction boundary.
 * What calls it:
 * Repository classes in `src/repositories`.
 * What it calls:
 * `src/lib/db/mockData.ts`.
 * One thing a junior engineer would likely get wrong:
 * Mutating shared arrays from multiple async paths without a serialization primitive and assuming JavaScript timing will behave.
 */

import type { DemoUser, LockAuditEvent, LockRecord } from "@/domain/locks/types";
import { demoUsers, seedAuditEvents, seedLocks } from "@/lib/db/mockData";

export class MockStore {
  private readonly users = new Map<string, DemoUser>();
  private readonly locksById = new Map<string, LockRecord>();
  private readonly lockIdByScope = new Map<string, string>();
  private readonly auditEvents: LockAuditEvent[] = [];
  private readonly scopeChains = new Map<string, Promise<void>>();

  constructor() {
    this.resetForTests();
  }

  listUsers(): DemoUser[] {
    return [...this.users.values()].map((user) => ({ ...user }));
  }

  getUserById(userId: string): DemoUser | null {
    const user = this.users.get(userId);
    return user ? { ...user } : null;
  }

  listLocks(): LockRecord[] {
    return [...this.locksById.values()].map((lock) => ({ ...lock }));
  }

  getLockById(lockId: string): LockRecord | null {
    const lock = this.locksById.get(lockId);
    return lock ? { ...lock } : null;
  }

  getLockByScope(scopeKey: string): LockRecord | null {
    const lockId = this.lockIdByScope.get(scopeKey);
    return lockId ? this.getLockById(lockId) : null;
  }

  saveLock(lock: LockRecord): LockRecord {
    this.locksById.set(lock.id, { ...lock });
    this.lockIdByScope.set(lock.scopeKey, lock.id);
    return { ...lock };
  }

  appendAuditEvent(event: LockAuditEvent): LockAuditEvent {
    this.auditEvents.unshift({ ...event });
    return { ...event };
  }

  listAuditEvents(limit: number): LockAuditEvent[] {
    return this.auditEvents.slice(0, limit).map((event) => ({ ...event }));
  }

  async runSerialized<T>(scopeKey: string, operation: () => Promise<T> | T): Promise<T> {
    const previous = this.scopeChains.get(scopeKey) ?? Promise.resolve();
    let releaseCurrent: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    const tail = previous.then(() => gate);

    this.scopeChains.set(scopeKey, tail);
    await previous;

    try {
      // ⚠️ SENIOR NOTE: If this serialization primitive is bypassed for writes on the same scope, the entire lock demo stops modeling real coordination.
      return await operation();
    } finally {
      releaseCurrent();
      if (this.scopeChains.get(scopeKey) === tail) {
        this.scopeChains.delete(scopeKey);
      }
    }
  }

  resetForTests(): void {
    this.users.clear();
    this.locksById.clear();
    this.lockIdByScope.clear();
    this.auditEvents.splice(0, this.auditEvents.length);

    for (const user of demoUsers) {
      this.users.set(user.id, { ...user });
    }

    for (const lock of seedLocks) {
      this.locksById.set(lock.id, { ...lock });
      this.lockIdByScope.set(lock.scopeKey, lock.id);
    }

    for (const event of seedAuditEvents) {
      this.auditEvents.push({ ...event });
    }
  }
}
