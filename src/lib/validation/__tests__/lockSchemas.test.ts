import { describe, expect, it } from "vitest";
import { acquireLockSchema } from "@/lib/validation/lockSchemas";

describe("acquireLockSchema", () => {
  it("rejects lease durations that are too short", () => {
    // Why this test matters:
    // Tiny leases make the system flap between active and expired states under normal latency.
    // This catches the production bug where a bad client payload creates impossible-to-use locks.
    const result = acquireLockSchema.safeParse({
      scopeType: "RESOURCE",
      scopeId: "invoice-0042",
      resourceLabel: "Invoice 0042 settlement",
      mode: "OPTIMISTIC",
      leaseDurationSeconds: 1,
      fallbackAction: "QUEUE"
    });

    expect(result.success).toBe(false);
  });
});
