"use client";

/*
 * What this file does:
 * Fetches session and dashboard data through React Query using the selected actor identity.
 * What calls it:
 * `src/components/dashboard/LockDashboard.tsx`.
 * What it calls:
 * `src/lib/http/apiClient.ts`.
 * One thing a junior engineer would likely get wrong:
 * Letting each component fetch its own slice independently and then fighting inconsistent cache invalidation.
 */

import { useQuery } from "@tanstack/react-query";
import type { LocksDashboardResponse, Session } from "@/domain/locks/types";
import { apiClient } from "@/lib/http/apiClient";

export function useSession(actorId: string) {
  return useQuery({
    queryKey: ["session", actorId],
    queryFn: () =>
      apiClient<{ actor: Session; availableActors: LocksDashboardResponse["availableActors"] }>(
        "/api/session",
        actorId
      )
  });
}

export function useLockDashboard(actorId: string, includeReleased: boolean) {
  return useQuery({
    queryKey: ["locks-dashboard", actorId, includeReleased],
    queryFn: () =>
      apiClient<LocksDashboardResponse>(
        `/api/locks?includeReleased=${includeReleased ? "true" : "false"}`,
        actorId
      )
  });
}
