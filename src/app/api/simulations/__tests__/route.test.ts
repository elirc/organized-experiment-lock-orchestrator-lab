import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/simulations/route";

describe("POST /api/simulations", () => {
  it("rejects a viewer who tries to run the simulator", async () => {
    // Why this test matters:
    // A viewer should never be able to trigger write-like operational workflows.
    // This catches the production bug where a UI-only role check exists but the endpoint still allows the call.
    const request = new Request("http://localhost/api/simulations", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-demo-user-id": "user_viewer_vera"
      },
      body: JSON.stringify({
        scopeType: "RESOURCE",
        scopeId: "invoice-0099",
        resourceLabel: "Invoice 0099 settlement",
        mode: "OPTIMISTIC",
        requestCount: 3,
        holdDurationMs: 100,
        leaseDurationSeconds: 10
      })
    });

    const response = await POST(request);
    expect(response.status).toBe(403);
  });
});
