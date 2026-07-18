import type { SimulationInput, SimulationResponse } from "@/domain/locks/types";

interface SimulationPanelProps {
  form: SimulationInput;
  onChange: <K extends keyof SimulationInput>(field: K, value: SimulationInput[K]) => void;
  onSubmit: () => void;
  result?: SimulationResponse;
  disabled: boolean;
  canRun: boolean;
}

export function SimulationPanel({
  form,
  onChange,
  onSubmit,
  result,
  disabled,
  canRun
}: SimulationPanelProps) {
  return (
    <div className="rounded-[28px] border border-black/5 bg-panel p-6 shadow-panel">
      <h2 className="font-display text-2xl text-steel">Concurrency simulator</h2>
      <p className="mt-1 text-sm text-slate-600">
        Fire overlapping requests at the same scope and inspect who wins, who falls back, and why.
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <label className="text-sm text-slate-700">
          Scope type
          <select
            className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
            value={form.scopeType}
            onChange={(event) =>
              onChange("scopeType", event.target.value as SimulationInput["scopeType"])
            }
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
            value={form.scopeId}
            onChange={(event) => onChange("scopeId", event.target.value)}
          />
        </label>
        <label className="text-sm text-slate-700">
          Resource label
          <input
            className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
            value={form.resourceLabel}
            onChange={(event) => onChange("resourceLabel", event.target.value)}
          />
        </label>
        <label className="text-sm text-slate-700">
          Lock mode
          <select
            className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
            value={form.mode}
            onChange={(event) => onChange("mode", event.target.value as SimulationInput["mode"])}
          >
            <option value="OPTIMISTIC">OPTIMISTIC</option>
            <option value="PESSIMISTIC">PESSIMISTIC</option>
          </select>
        </label>
        <label className="text-sm text-slate-700">
          Request count
          <input
            className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
            type="number"
            min={2}
            max={12}
            value={form.requestCount}
            onChange={(event) => onChange("requestCount", Number(event.target.value))}
          />
        </label>
        <label className="text-sm text-slate-700">
          Hold duration ms
          <input
            className="mt-2 w-full rounded-2xl border border-black/10 bg-white px-4 py-3"
            type="number"
            min={50}
            max={2000}
            value={form.holdDurationMs}
            onChange={(event) => onChange("holdDurationMs", Number(event.target.value))}
          />
        </label>
      </div>
      <button
        type="button"
        onClick={onSubmit}
        disabled={disabled || !canRun}
        className="mt-6 rounded-full bg-tide px-5 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
      >
        Run simulation
      </button>
      {result ? (
        <div className="mt-6 space-y-3">
          {result.attempts.map((attempt) => (
            <div key={attempt.requestId} className="rounded-2xl border border-black/5 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="font-semibold text-steel">{attempt.actorName}</div>
                  <div className="mt-1 text-sm text-slate-700">{attempt.detail}</div>
                </div>
                <span className="rounded-full bg-steel/10 px-3 py-1 text-xs font-semibold text-steel">
                  {attempt.status}
                </span>
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
