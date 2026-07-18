/*
 * What this file does:
 * Centralizes time math so lease windows and "expiring soon" calculations stay consistent.
 * What calls it:
 * `src/services/lockService.ts`, `src/services/dashboardService.ts`, and simulation flows.
 * What it calls:
 * The JavaScript `Date` API.
 * One thing a junior engineer would likely get wrong:
 * Repeating date arithmetic inline until some paths compare milliseconds and others compare seconds.
 */

export function addSeconds(isoDate: string | Date, seconds: number): string {
  const base = typeof isoDate === "string" ? new Date(isoDate) : isoDate;
  return new Date(base.getTime() + seconds * 1000).toISOString();
}

export function isExpired(leaseExpiresAt: string, now: Date): boolean {
  return new Date(leaseExpiresAt).getTime() <= now.getTime();
}

export function expiresWithin(leaseExpiresAt: string, windowMs: number, now: Date): boolean {
  const expiresAtMs = new Date(leaseExpiresAt).getTime();
  return expiresAtMs > now.getTime() && expiresAtMs - now.getTime() <= windowMs;
}
