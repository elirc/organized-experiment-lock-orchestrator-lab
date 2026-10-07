# Domain Model

```mermaid
erDiagram
  User ||--o{ LockRecord : owns
  User ||--o{ LockAuditEvent : performs
  LockRecord ||--o{ LockAuditEvent : emits

  User {
    string id
    string email
    string displayName
    string role
    string serviceName
  }

  LockRecord {
    string id
    string scopeKey
    string scopeType
    string scopeId
    string resourceLabel
    string mode
    string state
    string ownerUserId
    string ownerToken
    int version
    datetime leaseExpiresAt
  }

  LockAuditEvent {
    string id
    string lockId
    string actorUserId
    string eventType
    string summary
    json metadata
  }
```

## User

- Schema/model file: `prisma/schema.prisma` — `model User`
- Primary service file: `src/lib/auth/session.ts` — `resolveSession()`
- Notes:
  The user record is not just a UI identity. It is the source of truth for role and `serviceName`, and those fields are later attached to every lock action in `src/services/lockService.ts`.

## LockRecord

- Schema/model file: `prisma/schema.prisma` — `model LockRecord`
- Primary service file: `src/services/lockService.ts` — `acquireLock()`, `renewLock()`, `releaseLock()`
- Notes:
  `scopeKey` is the operational identity of the lock. `version` supports optimistic locking, and `leaseExpiresAt` supports stale lease cleanup through `LockService.expireActiveLocks()`.

## LockAuditEvent

- Schema/model file: `prisma/schema.prisma` — `model LockAuditEvent`
- Primary service file: `src/services/lockService.ts` plus `src/repositories/lockAuditRepository.ts`
- Notes:
  Audit events are written alongside lifecycle transitions so the timeline in `src/components/dashboard/AuditTimeline.tsx` reflects real backend state changes.

## Session

- Model file: `src/domain/locks/types.ts` — `interface Session`
- Primary service file: `src/lib/http/routeContext.ts` — `createRouteContext()`
- Notes:
  Session is not stored in Prisma in this learning project, but it is still a first-class domain object because every route and service call depends on it.

## Correction to the notes above

Two of the notes above overstate what the code does:

- "`leaseExpiresAt` supports stale lease cleanup through `LockService.expireActiveLocks()`" is true, but the cleanup is **lazy**: it runs only when a service method is called (`src/services/lockService.ts:34`, `:42`, `:126`, `:182`). There is no timer and no sweeper route. A lease whose time has passed stays `state: "ACTIVE"` in the store until the next request of any kind.
- "Audit events are written alongside lifecycle transitions so the timeline ... reflects real backend state changes" is true for success paths but not for the most common conflict. When a scope is already `ACTIVE`, `acquireLock()` returns at the pre-check (`src/services/lockService.ts:47-49`) **without** writing an audit event or bumping `contentionCount`. Only conflicts detected *inside* the serialized section reach the `LOCK_CONFLICT` write at `src/services/lockService.ts:85-94`. Scratch checks C5 and C6 (see `docs/learning/guided-reading-path.md`) confirm this; the default dashboard simulation produces three fallbacks and zero `LOCK_CONFLICT` events.

## LockRecord, field by field

`LockRecord` is declared at `src/domain/locks/types.ts:44-63` and mirrored by `model LockRecord` at `prisma/schema.prisma:53-77`. The table lists who writes each field and who reads it. "Nobody" in the reader column is a finding.

| Field | Written by | Read by | Notes |
| --- | --- | --- | --- |
| `id` | `upsertAcquiredLock()` — reuses `existing?.id` (`src/repositories/lockRepository.ts:106`) | renew/release routes, `LocksTable` | **One id per scope, forever.** Re-acquiring a released or expired scope keeps the same `id`. A `lockId` therefore names a scope row, not a lease. See "Why the id reuse matters" below. |
| `scopeKey` | `buildScopeKey()` (`src/domain/locks/types.ts:156-158`) | `MockStore.lockIdByScope` index (`src/lib/db/mockStore.ts:51`) | The uniqueness key. Prisma marks it `@unique` (`prisma/schema.prisma:55`). |
| `scopeType`, `scopeId`, `resourceLabel` | acquire input | UI only | `resourceLabel` is overwritten by every new acquirer, so the label shows whatever the last winner typed. |
| `mode` | acquire input | UI only | The mode of the *current* holder. The next acquirer can choose a different mode for the same scope. |
| `state` | acquire → `ACTIVE` (`lockRepository.ts:112`); release → `RELEASED` (`lockService.ts:220`); expiry → `EXPIRED` (`lockRepository.ts:91`) | state machine, dashboard summary | `STALE` is declared (`src/domain/locks/types.ts:19`) but never written. |
| `ownerUserId` | acquire (`lockRepository.ts:113`) | ownership checks (`lockService.ts:139`, `:197`) | The only ownership signal the server checks. |
| `ownerToken` | acquire, fresh each time (`lockRepository.ts:114`) | **nobody** | A lease-specific token that could be a fencing token, but no API accepts it and no check compares it. |
| `ownerService` | acquire, from the user record | error messages, UI | Each demo user has exactly one `serviceName` (`src/lib/db/mockData.ts:18-54`), so two workers of the same service are indistinguishable. |
| `acquisitionCount` | acquire, `+1` (`lockRepository.ts:116`) | UI | Survives across holders because the row is reused. |
| `contentionCount` | in-section conflict only (`lockService.ts:80-82`) | UI | Under-counts: pre-check conflicts do not increment it. |
| `version` | `+1` on acquire (`lockRepository.ts:118`), renew (`lockService.ts:163`), release (`lockService.ts:221`), expiry (`lockRepository.ts:92`) | optimistic compare (`lockRepository.ts:58`) | Monotonic per scope. Because it moves on every transition, a stale reader always fails the optimistic compare. |
| `leaseExpiresAt` | acquire, renew | expiry check (`lockRepository.ts:88`), `expiresWithin()` for the summary | ISO string written from the server clock. |
| `lastAcquiredAt`, `lastReleasedAt` | acquire, release | nobody on the server | Display data. |
| `createdAt`, `updatedAt` | acquire / every save | `LockRepository.list()` sort (`lockRepository.ts:28-32`) | `updatedAt` controls table order. |

## The lock state machine as implemented

```mermaid
stateDiagram-v2
  [*] --> ACTIVE: acquire (no row yet)
  ACTIVE --> RELEASED: releaseLock (owner or ADMIN)
  ACTIVE --> EXPIRED: expireActiveLocks (lease time passed, next service call)
  RELEASED --> ACTIVE: acquire (same row id reused)
  EXPIRED --> ACTIVE: acquire (same row id reused)
  ACTIVE --> ACTIVE: renewLock (owner or ADMIN, version+1)
```

`STALE` has no incoming edge. The guards are three one-liners in `src/services/lockStateMachine.ts:14-25`: `canRenew` and `canRelease` both mean `state === "ACTIVE"`, and `canReacquire` means "no row, or not `ACTIVE`". Scratch check C1 enumerates all four states against all three guards and passes.

### Why the id reuse matters (no fencing)

Because `id` is per-scope and ownership is per-user, the server cannot tell two leases held by the same user apart. Concretely (this is scratch check C8, which passes against a transcription of the real code):

1. Worker A, running as `user_ops_olivia`, acquires `RESOURCE:invoice-0042`. The row gets `id = lock_x`, `ownerToken = lease_1`.
2. Worker A pauses (GC, network partition) past `leaseExpiresAt`.
3. Worker B, also `user_ops_olivia`, calls acquire. `expireActiveLocks()` flips the row to `EXPIRED`, then `upsertAcquiredLock()` makes it `ACTIVE` again with the **same** `id = lock_x` and a new `ownerToken = lease_2`.
4. Worker A wakes up and calls `POST /api/locks/lock_x/release`. `releaseLock()` checks `lock.ownerUserId !== session.user.id` (`src/services/lockService.ts:197`) — they match — and releases Worker B's lease.

The textbook defence is a fencing token: the release (and any protected write) must present the token it was granted, and the server rejects tokens older than the current one. This codebase already generates the token (`src/repositories/lockRepository.ts:114`) and already has a monotonic `version`; it just never asks the caller for either on renew or release.

## LockAuditEvent, as written

- Event types declared: six (`src/domain/locks/types.ts:23-29`). Event types actually written: `LOCK_ACQUIRED` (`src/services/lockService.ts:112`), `LOCK_CONFLICT` (`:88`), `LOCK_RENEWED` (`:170`), `LOCK_RELEASED` (`:229`), `LOCK_EXPIRED` (`:247`). `LOCK_SIMULATION` is never written.
- Ordering: `MockStore.appendAuditEvent()` uses `unshift` (`src/lib/db/mockStore.ts:55-58`), so index 0 is newest; `listRecent(24)` (`src/services/dashboardService.ts:28`) is therefore the newest 24.
- `recentConflicts` in the dashboard summary is "`LOCK_CONFLICT` events within the newest 24 events" (`src/services/dashboardService.ts:36`), not a time window.
- Referential integrity: on the conflict path, `lockId` falls back to the literal string `"unknown"` when no row exists (`src/services/lockService.ts:86`). In the in-memory store that is harmless. Against the Prisma schema, `LockAuditEvent.lock` is a required relation (`prisma/schema.prisma:88`), so that insert would violate the foreign key. (In practice the fallback is hard to reach, because an in-section conflict implies some row exists for the scope.)
- Atomicity: the audit write happens *after* the lock save and outside `runSerialized` (`src/services/lockService.ts:109-119`). The SENIOR NOTE at `src/repositories/lockAuditRepository.ts:24` says events "should be appended from the same backend transition that changed the lock". In this single-threaded store nothing can interleave between the two synchronous calls, so the guarantee holds by accident; a real database port would need both writes in one transaction.

## Prisma schema vs. the mock: where they diverge

| Topic | `prisma/schema.prisma` | Mock behaviour |
| --- | --- | --- |
| `version` default | `@default(1)` (`:66`) | first acquire produces `0 + 1 = 1` (`lockRepository.ts:118`) — consistent |
| `eventType` | plain `String` (`:83`) | TypeScript union — the DB would accept any string |
| owner FK | `owner User @relation(...)` (`:72`) | no check; any `ownerUserId` string is stored |
| expiry index | `@@index([state, leaseExpiresAt])` (`:76`) | full scan in `expireLocks()` over `list()` (`lockRepository.ts:87`), which also sorts every call |
| `STALE` | in the enum (`:27`) | never produced |

## Exercises

**Goal:** Turn `ownerToken` into a fencing token. **Check:** Add `ownerToken` to `ReleaseLockInput` (`src/domain/locks/types.ts:88-90`) and `releaseLockSchema` (`src/lib/validation/lockSchemas.ts:28-31`), reject with `LOCK_NOT_OWNER` when `input.ownerToken !== lock.ownerToken` in `releaseLock()`, and re-run the C8 scenario: the stale release must now fail while the new holder's release succeeds.

**Goal:** Decide what `STALE` means or delete it. **Check:** `grep -rn '"STALE"' src` should return either zero lines (deleted from the union, the table tone, and the summary) or at least one assignment site.

**Goal:** Make conflict metrics honest. **Check:** Move the contention bump and `LOCK_CONFLICT` audit write so they also run on the pre-check rejection at `src/services/lockService.ts:47-49`, then run the default simulation and confirm "Recent conflicts" shows 3 instead of 0.
