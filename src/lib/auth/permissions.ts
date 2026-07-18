/*
 * What this file does:
 * Centralizes role-to-permission mapping and explicit permission checks.
 * What calls it:
 * `src/lib/auth/session.ts`, `src/lib/http/routeContext.ts`, and tests.
 * What it calls:
 * Shared domain types from `src/domain/locks/types.ts`.
 * One thing a junior engineer would likely get wrong:
 * Checking raw roles inside route files until permission rules become duplicated and drift out of sync.
 */

import type { AppRole, Permission } from "@/domain/locks/types";

const rolePermissions: Record<AppRole, Permission[]> = {
  ADMIN: ["locks:read", "locks:write", "locks:force_release", "locks:simulate"],
  OPERATOR: ["locks:read", "locks:write", "locks:simulate"],
  VIEWER: ["locks:read"]
};

export function permissionsForRole(role: AppRole): Permission[] {
  return rolePermissions[role];
}

export function hasPermission(role: AppRole, permission: Permission): boolean {
  return permissionsForRole(role).includes(permission);
}

export class AuthorizationError extends Error {
  readonly status = 403;

  constructor(message: string) {
    super(message);
    this.name = "AuthorizationError";
  }
}

export function assertPermission(role: AppRole, permission: Permission): void {
  // ⚠️ SENIOR NOTE: Centralizing permission checks is what keeps UI affordances from becoming the real security boundary.
  if (!hasPermission(role, permission)) {
    throw new AuthorizationError(`Role ${role} cannot perform ${permission}.`);
  }
}
