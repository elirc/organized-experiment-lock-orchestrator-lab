"use client";

/*
 * What this file does:
 * Provides React Query mutations for acquire, renew, release, and simulation actions.
 * What calls it:
 * `src/components/dashboard/LockDashboard.tsx`.
 * What it calls:
 * `src/lib/http/apiClient.ts` and React Query cache invalidation.
 * One thing a junior engineer would likely get wrong:
 * Forgetting to invalidate read models after mutations, leaving the dashboard stale after a lock transition.
 */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  AcquireLockInput,
  LockActionResponse,
  ReleaseLockInput,
  RenewLockInput,
  SimulationInput,
  SimulationResponse
} from "@/domain/locks/types";
import { apiClient } from "@/lib/http/apiClient";

export function useLockActions(actorId: string, includeReleased: boolean) {
  const queryClient = useQueryClient();

  const invalidateDashboard = async () => {
    await queryClient.invalidateQueries({
      queryKey: ["locks-dashboard", actorId, includeReleased]
    });
  };

  const acquireMutation = useMutation({
    mutationFn: (input: AcquireLockInput) =>
      apiClient<LockActionResponse>("/api/locks", actorId, {
        method: "POST",
        body: JSON.stringify(input)
      }),
    onSuccess: invalidateDashboard
  });

  const renewMutation = useMutation({
    mutationFn: ({ lockId, input }: { lockId: string; input: RenewLockInput }) =>
      apiClient<LockActionResponse>(`/api/locks/${lockId}/renew`, actorId, {
        method: "POST",
        body: JSON.stringify(input)
      }),
    onSuccess: invalidateDashboard
  });

  const releaseMutation = useMutation({
    mutationFn: ({ lockId, input }: { lockId: string; input: ReleaseLockInput }) =>
      apiClient<LockActionResponse>(`/api/locks/${lockId}/release`, actorId, {
        method: "POST",
        body: JSON.stringify(input)
      }),
    onSuccess: invalidateDashboard
  });

  const simulationMutation = useMutation({
    mutationFn: (input: SimulationInput) =>
      apiClient<SimulationResponse>("/api/simulations", actorId, {
        method: "POST",
        body: JSON.stringify(input)
      }),
    onSuccess: invalidateDashboard
  });

  return {
    acquireMutation,
    renewMutation,
    releaseMutation,
    simulationMutation
  };
}
