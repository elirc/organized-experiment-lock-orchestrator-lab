/*
 * What this file does:
 * Seeds demo users and an initial lock so the dashboard is useful before any interaction.
 * What calls it:
 * `src/lib/db/mockStore.ts`.
 * What it calls:
 * `src/lib/utils/id.ts`.
 * One thing a junior engineer would likely get wrong:
 * Starting with empty data and forgetting that a learning dashboard needs realistic state on first load.
 */

import type { DemoUser, LockAuditEvent, LockRecord } from "@/domain/locks/types";
import { createId } from "@/lib/utils/id";
import { addSeconds } from "@/lib/utils/time";

const now = new Date();

export const demoUsers: DemoUser[] = [
  {
    id: "user_admin_alex",
    displayName: "Alex Admin",
    email: "alex@example.com",
    role: "ADMIN",
    serviceName: "control-plane"
  },
  {
    id: "user_ops_olivia",
    displayName: "Olivia Operator",
    email: "olivia@example.com",
    role: "OPERATOR",
    serviceName: "checkout-worker"
  },
  {
    id: "user_ops_pavel",
    displayName: "Pavel Operator",
    email: "pavel@example.com",
    role: "OPERATOR",
    serviceName: "billing-worker"
  },
  {
    id: "user_ops_nina",
    displayName: "Nina Operator",
    email: "nina@example.com",
    role: "OPERATOR",
    serviceName: "inventory-worker"
  },
  {
    id: "user_viewer_vera",
    displayName: "Vera Viewer",
    email: "vera@example.com",
    role: "VIEWER",
    serviceName: "ops-dashboard"
  }
];

export const seedLocks: LockRecord[] = [
  {
    id: "lock_inventory_sync",
    scopeKey: "JOB:inventory-sync-nightly",
    scopeType: "JOB",
    scopeId: "inventory-sync-nightly",
    resourceLabel: "Nightly inventory sync job",
    mode: "PESSIMISTIC",
    state: "ACTIVE",
    ownerUserId: "user_ops_nina",
    ownerToken: createId("lease"),
    ownerService: "inventory-worker",
    acquisitionCount: 3,
    contentionCount: 1,
    version: 7,
    leaseExpiresAt: addSeconds(now, 45),
    lastAcquiredAt: now.toISOString(),
    lastReleasedAt: null,
    createdAt: new Date(now.getTime() - 60 * 60 * 1000).toISOString(),
    updatedAt: now.toISOString()
  }
];

export const seedAuditEvents: LockAuditEvent[] = [
  {
    id: createId("audit"),
    lockId: "lock_inventory_sync",
    actorUserId: "user_ops_nina",
    eventType: "LOCK_ACQUIRED",
    summary: "Nina Operator acquired inventory-sync-nightly using pessimistic mode.",
    metadata: {
      scopeKey: "JOB:inventory-sync-nightly",
      mode: "PESSIMISTIC"
    },
    createdAt: new Date(now.getTime() - 2 * 60 * 1000).toISOString()
  }
];
