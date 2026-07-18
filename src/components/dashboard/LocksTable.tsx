import type { LockRecord } from "@/domain/locks/types";

interface LocksTableProps {
  locks: LockRecord[];
  currentUserId: string;
  currentRole: "ADMIN" | "OPERATOR" | "VIEWER";
  onRenew: (lockId: string) => void;
  onRelease: (lockId: string) => void;
  mutationPending: boolean;
}

function statusTone(state: LockRecord["state"]): string {
  if (state === "ACTIVE") return "bg-emerald-100 text-emerald-800";
  if (state === "EXPIRED") return "bg-amber-100 text-amber-800";
  if (state === "STALE") return "bg-rose-100 text-rose-800";
  return "bg-slate-100 text-slate-700";
}

export function LocksTable({
  locks,
  currentUserId,
  currentRole,
  onRenew,
  onRelease,
  mutationPending
}: LocksTableProps) {
  return (
    <div className="overflow-hidden rounded-[28px] border border-black/5 bg-panel shadow-panel">
      <div className="border-b border-black/5 px-6 py-5">
        <h2 className="font-display text-2xl text-steel">Live lock inventory</h2>
        <p className="mt-1 text-sm text-slate-600">
          Scoped locks show owner, version, lease window, and operational actions.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="min-w-full text-left text-sm">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="px-6 py-3 font-medium">Scope</th>
              <th className="px-6 py-3 font-medium">Owner</th>
              <th className="px-6 py-3 font-medium">Mode</th>
              <th className="px-6 py-3 font-medium">Lease</th>
              <th className="px-6 py-3 font-medium">Version</th>
              <th className="px-6 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {locks.map((lock) => {
              const canMutate = currentRole !== "VIEWER";
              const canReleaseLock = canMutate && (lock.ownerUserId === currentUserId || currentRole === "ADMIN");

              return (
                <tr key={lock.id} className="border-t border-black/5">
                  <td className="px-6 py-4 align-top">
                    <div className="font-medium text-steel">{lock.resourceLabel}</div>
                    <div className="mt-1 font-mono text-xs text-slate-500">{lock.scopeKey}</div>
                    <span className={`mt-2 inline-flex rounded-full px-2 py-1 text-xs ${statusTone(lock.state)}`}>
                      {lock.state}
                    </span>
                  </td>
                  <td className="px-6 py-4 align-top text-slate-700">
                    <div>{lock.ownerService}</div>
                    <div className="mt-1 text-xs text-slate-500">{lock.ownerUserId}</div>
                  </td>
                  <td className="px-6 py-4 align-top text-slate-700">{lock.mode}</td>
                  <td className="px-6 py-4 align-top text-slate-700">
                    <div>{new Date(lock.leaseExpiresAt).toLocaleTimeString()}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      Acquired {lock.acquisitionCount} times
                    </div>
                  </td>
                  <td className="px-6 py-4 align-top text-slate-700">
                    <div>v{lock.version}</div>
                    <div className="mt-1 text-xs text-slate-500">
                      {lock.contentionCount} conflicts
                    </div>
                  </td>
                  <td className="px-6 py-4 align-top">
                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => onRenew(lock.id)}
                        disabled={!canMutate || mutationPending || lock.state !== "ACTIVE"}
                        className="rounded-full border border-steel/20 px-4 py-2 text-left text-xs font-semibold text-steel disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Renew lease
                      </button>
                      <button
                        type="button"
                        onClick={() => onRelease(lock.id)}
                        disabled={!canReleaseLock || mutationPending || lock.state !== "ACTIVE"}
                        className="rounded-full border border-ember/30 px-4 py-2 text-left text-xs font-semibold text-ember disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Release
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {locks.length === 0 ? (
              <tr>
                <td className="px-6 py-8 text-slate-500" colSpan={6}>
                  No locks match the current filter.
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
