import { beforeEach, describe, expect, it } from "vitest";
import type { Session } from "@/domain/locks/types";
import { store } from "@/lib/db/storeSingleton";
import { LockService } from "@/services/lockService";

describe("LockService transitions", () => {
  beforeEach(() => {
    store.resetForTests();
  });

  it("rejects renewing a lock after it has already been released", async () => {
    // Why this test matters:
    // A released lease must stay dead; reviving it through renew would corrupt the lock lifecycle.
    // This catches the production bug where state transitions accept stale actions from delayed clients.
    const service = new LockService();
    const session: Session = {
      user: {
        id: "user_ops_olivia",
        displayName: "Olivia Operator",
        email: "olivia@example.com",
        role: "OPERATOR",
        serviceName: "checkout-worker"
      },
      permissions: ["locks:read", "locks:write", "locks:simulate"]
    };

    const acquired = await service.acquireLock(session, {
      scopeType: "RESOURCE",
      scopeId: "invoice-1234",
      resourceLabel: "Invoice 1234 settlement",
      mode: "PESSIMISTIC",
      leaseDurationSeconds: 30,
      fallbackAction: "RETRY"
    });

    expect(acquired.ok).toBe(true);

    await service.releaseLock(session, acquired.lock!.id, {
      reason: "Finished processing."
    });

    const renewed = await service.renewLock(session, acquired.lock!.id, {
      leaseDurationSeconds: 30
    });

    expect(renewed.ok).toBe(false);
    expect(renewed.failure?.code).toBe("INVALID_TRANSITION");
  });
});
