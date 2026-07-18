/*
 * What this file does:
 * Reads demo users from the shared store so auth and UI can resolve actors consistently.
 * What calls it:
 * `src/lib/auth/session.ts`, `src/services/simulationService.ts`, and the session route.
 * What it calls:
 * `src/lib/db/storeSingleton.ts`.
 * One thing a junior engineer would likely get wrong:
 * Reaching into mock data directly from multiple layers instead of keeping a repository seam for later DB migration.
 */

import type { DemoUser } from "@/domain/locks/types";
import { store } from "@/lib/db/storeSingleton";

export class UserRepository {
  list(): DemoUser[] {
    return store.listUsers();
  }

  getById(userId: string): DemoUser | null {
    // ⚠️ SENIOR NOTE: Auth should resolve from a repository seam like this, not from client-provided role claims.
    return store.getUserById(userId);
  }

  listOperators(): DemoUser[] {
    return store.listUsers().filter((user) => user.role !== "VIEWER");
  }
}
