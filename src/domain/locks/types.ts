/*
 * What this file does:
 * Defines the domain types shared across auth, services, repositories, routes, and UI.
 * What calls it:
 * `src/services/lockService.ts`, `src/lib/auth/session.ts`, API routes, hooks, and dashboard components.
 * What it calls:
 * This file is intentionally dependency-light and only exports types and small helpers.
 * One thing a junior engineer would likely get wrong:
 * Mixing request DTOs and persisted lock records together until ownership, state, and audit fields blur.
 */

export type AppRole = "ADMIN" | "OPERATOR" | "VIEWER";
export type Permission =
  | "locks:read"
  | "locks:write"
  | "locks:force_release"
  | "locks:simulate";

export type LockState = "ACTIVE" | "EXPIRED" | "RELEASED" | "STALE";
export type LockMode = "OPTIMISTIC" | "PESSIMISTIC";
export type LockScopeType = "RESOURCE" | "USER" | "JOB";
export type FallbackAction = "RETRY" | "QUEUE" | "READ_ONLY";
export type AuditEventType =
  | "LOCK_ACQUIRED"
  | "LOCK_RENEWED"
  | "LOCK_RELEASED"
  | "LOCK_EXPIRED"
  | "LOCK_CONFLICT"
  | "LOCK_SIMULATION";

export interface DemoUser {
  id: string;
  displayName: string;
  email: string;
  role: AppRole;
  serviceName: string;
}

export interface Session {
  user: DemoUser;
  permissions: Permission[];
}

export interface LockRecord {
  id: string;
  scopeKey: string;
  scopeType: LockScopeType;
  scopeId: string;
  resourceLabel: string;
  mode: LockMode;
  state: LockState;
  ownerUserId: string;
  ownerToken: string;
  ownerService: string;
  acquisitionCount: number;
  contentionCount: number;
  version: number;
  leaseExpiresAt: string;
  lastAcquiredAt: string | null;
  lastReleasedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface LockAuditEvent {
  id: string;
  lockId: string;
  actorUserId: string;
  eventType: AuditEventType;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AcquireLockInput {
  scopeType: LockScopeType;
  scopeId: string;
  resourceLabel: string;
  mode: LockMode;
  leaseDurationSeconds: number;
  fallbackAction: FallbackAction;
}

export interface RenewLockInput {
  leaseDurationSeconds: number;
}

export interface ReleaseLockInput {
  reason: string;
}

export interface LockActionFailure {
  code:
    | "LOCK_HELD"
    | "LOCK_NOT_FOUND"
    | "LOCK_NOT_ACTIVE"
    | "LOCK_EXPIRED"
    | "LOCK_VERSION_CONFLICT"
    | "LOCK_NOT_OWNER"
    | "INVALID_TRANSITION";
  message: string;
  retryAfterMs?: number;
  fallbackAction?: FallbackAction;
  ownerDisplayName?: string;
}

export interface LockActionResponse {
  ok: boolean;
  lock?: LockRecord;
  failure?: LockActionFailure;
}

export interface DashboardSummary {
  activeLocks: number;
  staleLocks: number;
  expiringSoon: number;
  recentConflicts: number;
}

export interface LocksDashboardResponse {
  actor: Session;
  locks: LockRecord[];
  events: LockAuditEvent[];
  summary: DashboardSummary;
  availableActors: DemoUser[];
}

export interface SimulationInput {
  scopeType: LockScopeType;
  scopeId: string;
  resourceLabel: string;
  mode: LockMode;
  requestCount: number;
  holdDurationMs: number;
  leaseDurationSeconds: number;
}

export interface SimulationAttempt {
  requestId: string;
  actorUserId: string;
  actorName: string;
  status: "ACQUIRED" | "FALLBACK" | "RELEASED";
  detail: string;
  startedAt: string;
  finishedAt: string;
}

export interface SimulationResponse {
  actor: Session;
  mode: LockMode;
  scopeKey: string;
  attempts: SimulationAttempt[];
  finalLocks: LockRecord[];
}

export function buildScopeKey(scopeType: LockScopeType, scopeId: string): string {
  return `${scopeType}:${scopeId}`;
}
