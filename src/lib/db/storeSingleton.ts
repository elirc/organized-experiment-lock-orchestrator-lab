/*
 * What this file does:
 * Exposes a single mock store instance so all routes and services share one lock state in development.
 * What calls it:
 * Repository constructors and test setup helpers.
 * What it calls:
 * `src/lib/db/mockStore.ts`.
 * One thing a junior engineer would likely get wrong:
 * Instantiating a new store per request and then wondering why no lock contention is visible.
 */

import { MockStore } from "@/lib/db/mockStore";

declare global {
  var __lockLabStore: MockStore | undefined;
}

export const store = globalThis.__lockLabStore ?? new MockStore();

if (!globalThis.__lockLabStore) {
  globalThis.__lockLabStore = store;
}
