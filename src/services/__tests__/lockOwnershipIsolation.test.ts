import { beforeEach, describe, expect, it } from "vitest";
import type { Session } from "@/domain/locks/types";
import { store } from "@/lib/db/storeSingleton";
import { LockService } from "@/services/lockService";

describe("LockService ownership isolation", () => {
  beforeEach(() => {
    store.resetForTests();
  });

  it("blocks one operator from releasing another operator's active lock", async () => {
    // Why this test matters:
    // Even without tenants, ownership scoping is still a data-isolation rule for operational actions.
    // This catches the production bug where any authenticated operator could unlock another workflow's lease.
    const service = new LockService();
    const oliviaSession: Session = {
      user: {
        id: "user_ops_olivia",
        displayName: "Olivia Operator",
        email: "olivia@example.com",
        role: "OPERATOR",
        serviceName: "checkout-worker"
      },
      permissions: ["locks:read", "locks:write", "locks:simulate"]
    };

    const result = await service.releaseLock(oliviaSession, "lock_inventory_sync", {
      reason: "Trying to clean up someone else's lease."
    });

    expect(result.ok).toBe(false);
    expect(result.failure?.code).toBe("LOCK_NOT_OWNER");
  });
});
