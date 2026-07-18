"use client";

/*
 * What this file does:
 * Orchestrates the dashboard UI, actor switching, form state, and calls into the React Query hooks.
 * What calls it:
 * `src/app/page.tsx`.
 * What it calls:
 * `src/hooks/useLockDashboard.ts`, `src/hooks/useLockActions.ts`, and the dashboard presentation components.
 * One thing a junior engineer would likely get wrong:
 * Moving mutation rules into click handlers here instead of keeping this file as a composition layer over server-owned behavior.
 */

import { startTransition, useDeferredValue, useState } from "react";
import type { AcquireLockInput, SimulationInput } from "@/domain/locks/types";
import { AuditTimeline } from "@/components/dashboard/AuditTimeline";
import { LocksTable } from "@/components/dashboard/LocksTable";
import { SimulationPanel } from "@/components/dashboard/SimulationPanel";
import { useLockActions } from "@/hooks/useLockActions";
import { useLockDashboard, useSession } from "@/hooks/useLockDashboard";

const defaultAcquireForm: AcquireLockInput = {
  scopeType: "RESOURCE",
  scopeId: "invoice-0042",
  resourceLabel: "Invoice 0042 settlement",
  mode: "OPTIMISTIC",
  leaseDurationSeconds: 30,
  fallbackAction: "QUEUE"
};

const defaultSimulationForm: SimulationInput = {
  scopeType: "RESOURCE",
  scopeId: "invoice-0042",
  resourceLabel: "Invoice 0042 settlement",
  mode: "OPTIMISTIC",
  requestCount: 4,
  holdDurationMs: 250,
  leaseDurationSeconds: 10
};

function errorMessage(error: unknown): string | null {
  return error instanceof Error ? error.message : null;
}

export function LockDashboard() {
  const [actorId, setActorId] = useState("user_ops_olivia");
  const [includeReleased, setIncludeReleased] = useState(false);
  const [acquireForm, setAcquireForm] = useState<AcquireLockInput>(defaultAcquireForm);
  const [simulationForm, setSimulationForm] = useState<SimulationInput>(defaultSimulationForm);
  const deferredActorId = useDeferredValue(actorId);

  const sessionQuery = useSession(deferredActorId);
  const dashboardQuery = useLockDashboard(deferredActorId, includeReleased);
  const { acquireMutation, renewMutation, releaseMutation, simulationMutation } = useLockActions(
    deferredActorId,
    includeReleased
  );

  const actor = dashboardQuery.data?.actor ?? sessionQuery.data?.actor;
  const actors = dashboardQuery.data?.availableActors ?? sessionQuery.data?.availableActors ?? [];

  const actionsDisabled =
    acquireMutation.isPending || renewMutation.isPending || releaseMutation.isPending || simulationMutation.isPending;

  const canWrite = actor?.user.role === "ADMIN" || actor?.user.role === "OPERATOR";
  const canRunSimulation = canWrite;

  const updateSimulationForm = <K extends keyof SimulationInput>(
    field: K,
    value: SimulationInput[K]
  ) => {
    setSimulationForm((current) => ({
      ...current,
      [field]: value
    }) as SimulationInput);
  };

  const combinedError = [
    errorMessage(sessionQuery.error),
    errorMessage(dashboardQuery.error),
    errorMessage(acquireMutation.error),
    errorMessage(renewMutation.error),
    errorMessage(releaseMutation.error),
    errorMessage(simulationMutation.error)
  ]
    .filter(Boolean)
    .join(" ");

  const summaryCards = dashboardQuery.data
    ? [
        { label: "Active locks", value: dashboardQuery.data.summary.activeLocks, tone: "text-tide" },
        { label: "Expiring soon", value: dashboardQuery.data.summary.expiringSoon, tone: "text-ember" },
        { label: "Stale or expired", value: dashboardQuery.data.summary.staleLocks, tone: "text-rose-700" },
        { label: "Recent conflicts", value: dashboardQuery.data.summary.recentConflicts, tone: "text-steel" }
      ]
    : [];

  return (
    <main className="mx-auto max-w-7xl px-6 py-10">
      <section className="rounded-[36px] border border-black/5 bg-panel/90 p-8 shadow-panel">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div>
            <div className="text-sm uppercase tracking-[0.3em] text-ember">Coordination lab</div>
            <h1 className="mt-3 font-display text-5xl leading-tight text-steel">
              Distributed Locking &amp; Concurrency Control
            </h1>
            <p className="mt-4 max-w-3xl text-base text-slate-600">
              Explore scoped leases, optimistic versus pessimistic acquisition, stale lock handling, and fallback behavior
              through a realistic backend-oriented operations console.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm text-slate-700">
              Acting user
              <select
                className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
                value={actorId}
                onChange={(event) => {
                  // ⚠️ SENIOR NOTE: Switching actor IDs is effectively switching auth context, so every server request must key off this value.
                  startTransition(() => {
                    setActorId(event.target.value);
                  });
                }}
              >
                {actors.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.displayName} ({candidate.role})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-end gap-3 rounded-2xl border border-black/10 bg-white px-4 py-3 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={includeReleased}
                onChange={(event) => setIncludeReleased(event.target.checked)}
              />
              Show released locks
            </label>
          </div>
        </div>

        {actor ? (
          <div className="mt-6 rounded-3xl bg-steel px-5 py-4 text-white">
            <div className="text-xs uppercase tracking-[0.25em] text-slate-200">Resolved session</div>
            <div className="mt-2 text-lg font-semibold">
              {actor.user.displayName} operating as {actor.user.serviceName}
            </div>
            <div className="mt-1 text-sm text-slate-200">
              Role: {actor.user.role}. Permissions: {actor.permissions.join(", ")}
            </div>
          </div>
        ) : null}

        {combinedError ? (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {combinedError}
          </div>
        ) : null}
      </section>

      <section className="mt-8 grid gap-4 md:grid-cols-4">
        {summaryCards.map((card) => (
          <div key={card.label} className="rounded-[28px] border border-black/5 bg-panel p-6 shadow-panel">
            <div className="text-sm uppercase tracking-[0.2em] text-slate-500">{card.label}</div>
            <div className={`mt-4 text-4xl font-semibold ${card.tone}`}>{card.value}</div>
          </div>
        ))}
      </section>

      <section className="mt-8 grid gap-8 xl:grid-cols-[1.2fr,0.8fr]">
        <div className="space-y-8">
          <div className="rounded-[28px] border border-black/5 bg-panel p-6 shadow-panel">
            <h2 className="font-display text-2xl text-steel">Acquire a scoped lock</h2>
            <p className="mt-1 text-sm text-slate-600">
              Acquire per-resource, per-user, or per-job leases with an explicit fallback path.
            </p>
            <div className="mt-6 grid gap-4 md:grid-cols-2">
              <label className="text-sm text-slate-700">
                Scope type
                <select
                  className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
                  value={acquireForm.scopeType}
                  onChange={(event) => setAcquireForm((current) => ({ ...current, scopeType: event.target.value as AcquireLockInput["scopeType"] }))}
                >
                  <option value="RESOURCE">RESOURCE</option>
                  <option value="USER">USER</option>
                  <option value="JOB">JOB</option>
                </select>
              </label>
              <label className="text-sm text-slate-700">
                Scope id
                <input
                  className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
                  value={acquireForm.scopeId}
                  onChange={(event) => setAcquireForm((current) => ({ ...current, scopeId: event.target.value }))}
                />
              </label>
              <label className="text-sm text-slate-700">
                Resource label
                <input
                  className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
                  value={acquireForm.resourceLabel}
                  onChange={(event) => setAcquireForm((current) => ({ ...current, resourceLabel: event.target.value }))}
                />
              </label>
              <label className="text-sm text-slate-700">
                Lock mode
                <select
                  className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
                  value={acquireForm.mode}
                  onChange={(event) => setAcquireForm((current) => ({ ...current, mode: event.target.value as AcquireLockInput["mode"] }))}
                >
                  <option value="OPTIMISTIC">OPTIMISTIC</option>
                  <option value="PESSIMISTIC">PESSIMISTIC</option>
                </select>
              </label>
              <label className="text-sm text-slate-700">
                Lease duration seconds
                <input
                  className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
                  type="number"
                  min={5}
                  max={300}
                  value={acquireForm.leaseDurationSeconds}
                  onChange={(event) =>
                    setAcquireForm((current) => ({
                      ...current,
                      leaseDurationSeconds: Number(event.target.value)
                    }))
                  }
                />
              </label>
              <label className="text-sm text-slate-700">
                Fallback
                <select
                  className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
                  value={acquireForm.fallbackAction}
                  onChange={(event) =>
                    setAcquireForm((current) => ({
                      ...current,
                      fallbackAction: event.target.value as AcquireLockInput["fallbackAction"]
                    }))
                  }
                >
                  <option value="RETRY">RETRY</option>
                  <option value="QUEUE">QUEUE</option>
                  <option value="READ_ONLY">READ_ONLY</option>
                </select>
              </label>
            </div>
            <button
              type="button"
              disabled={!canWrite || actionsDisabled}
              onClick={() => acquireMutation.mutate(acquireForm)}
              className="mt-6 rounded-full bg-ember px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              Acquire lock
            </button>
          </div>

          <LocksTable
            locks={dashboardQuery.data?.locks ?? []}
            currentUserId={actor?.user.id ?? ""}
            currentRole={actor?.user.role ?? "VIEWER"}
            mutationPending={actionsDisabled}
            onRenew={(lockId) => renewMutation.mutate({ lockId, input: { leaseDurationSeconds: 30 } })}
            onRelease={(lockId) => releaseMutation.mutate({ lockId, input: { reason: "Released from dashboard." } })}
          />
        </div>

        <div className="space-y-8">
          <SimulationPanel
            form={simulationForm}
            onChange={updateSimulationForm}
            onSubmit={() => simulationMutation.mutate(simulationForm)}
            result={simulationMutation.data}
            disabled={actionsDisabled}
            canRun={canRunSimulation}
          />
          <AuditTimeline events={dashboardQuery.data?.events ?? []} actors={actors} />
        </div>
      </section>
    </main>
  );
}
