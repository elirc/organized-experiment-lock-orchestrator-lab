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
