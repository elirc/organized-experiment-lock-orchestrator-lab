/*
 * What this file does:
 * Generates stable-looking IDs for mock records and request traces.
 * What calls it:
 * Repositories and services creating locks, audit events, and simulation attempts.
 * What it calls:
 * Built-in `Date` and `Math.random`.
 * One thing a junior engineer would likely get wrong:
 * Using array indexes as IDs, which breaks when events are reordered or removed.
 */

export function createId(prefix: string): string {
  const timestamp = Date.now().toString(36);
  const entropy = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${timestamp}_${entropy}`;
}
