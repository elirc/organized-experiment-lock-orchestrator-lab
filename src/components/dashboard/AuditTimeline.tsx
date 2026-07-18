import type { DemoUser, LockAuditEvent } from "@/domain/locks/types";

interface AuditTimelineProps {
  events: LockAuditEvent[];
  actors: DemoUser[];
}

export function AuditTimeline({ events, actors }: AuditTimelineProps) {
  return (
    <div className="rounded-[28px] border border-black/5 bg-panel p-6 shadow-panel">
      <h2 className="font-display text-2xl text-steel">Audit timeline</h2>
      <p className="mt-1 text-sm text-slate-600">
        Every acquisition, renewal, release, expiry, and conflict lands here.
      </p>
      <div className="mt-6 space-y-4">
        {events.map((event) => {
          const actor = actors.find((candidate) => candidate.id === event.actorUserId);

          return (
            <div key={event.id} className="rounded-2xl border border-black/5 bg-slate-50 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-steel">{event.eventType}</div>
                  <div className="mt-1 text-sm text-slate-700">{event.summary}</div>
                  <div className="mt-2 text-xs text-slate-500">
                    Actor: {actor?.displayName ?? event.actorUserId}
                  </div>
                </div>
                <div className="text-xs text-slate-500">
                  {new Date(event.createdAt).toLocaleTimeString()}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
