/*
 * What this file does:
 * Simulates concurrent actors competing for the same lock and records the resulting timeline.
 * What calls it:
 * `src/app/api/simulations/route.ts`.
 * What it calls:
 * `src/services/lockService.ts` and `src/repositories/userRepository.ts`.
 * One thing a junior engineer would likely get wrong:
 * Running requests sequentially and calling it a concurrency test, which hides the very race they wanted to prove.
 */

import type { Session, SimulationAttempt, SimulationInput, SimulationResponse } from "@/domain/locks/types";
import { buildScopeKey } from "@/domain/locks/types";
import { UserRepository } from "@/repositories/userRepository";
import { createId } from "@/lib/utils/id";
import { LockService } from "@/services/lockService";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

export class SimulationService {
  constructor(
    private readonly lockService = new LockService(),
    private readonly userRepository = new UserRepository()
  ) {}

  async run(session: Session, input: SimulationInput): Promise<SimulationResponse> {
    const actors = this.userRepository.listOperators().slice(0, input.requestCount);

    const attempts = await Promise.all(
      Array.from({ length: input.requestCount }, async (_, index) => {
        const actor = actors[index % actors.length] ?? session.user;
        const requestId = createId("req");
        const startedAt = new Date().toISOString();

        // ⚠️ SENIOR NOTE: Without deliberate overlap, a demo simulation can accidentally serialize itself and teach the wrong lesson.
        await sleep(index * 30);

        const acquisition = await this.lockService.acquireLock(
          { user: actor, permissions: session.permissions },
          {
            scopeType: input.scopeType,
            scopeId: input.scopeId,
            resourceLabel: input.resourceLabel,
            mode: input.mode,
            leaseDurationSeconds: input.leaseDurationSeconds,
            fallbackAction: "RETRY"
          }
        );

        if (!acquisition.ok || !acquisition.lock) {
          return {
            requestId,
            actorUserId: actor.id,
            actorName: actor.displayName,
            status: "FALLBACK",
            detail: acquisition.failure?.message ?? "Fallback path triggered.",
            startedAt,
            finishedAt: new Date().toISOString()
          } satisfies SimulationAttempt;
        }

        await sleep(input.holdDurationMs);

        await this.lockService.releaseLock(
          { user: actor, permissions: session.permissions },
          acquisition.lock.id,
          {
            reason: "Simulation completed."
          }
        );

        return {
          requestId,
          actorUserId: actor.id,
          actorName: actor.displayName,
          status: "RELEASED",
          detail: `${actor.serviceName} acquired and released ${acquisition.lock.scopeKey}.`,
          startedAt,
          finishedAt: new Date().toISOString()
        } satisfies SimulationAttempt;
      })
    );

    return {
      actor: session,
      mode: input.mode,
      scopeKey: buildScopeKey(input.scopeType, input.scopeId),
      attempts: attempts.sort((left, right) => left.finishedAt.localeCompare(right.finishedAt)),
      finalLocks: this.lockService.listLocks(true)
    };
  }
}
