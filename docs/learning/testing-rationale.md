# Testing Rationale

`src/app/api/simulations/__tests__/route.test.ts` — `rejects a viewer who tries to run the simulator`

This is the right auth test for this project because the simulator is the most obviously dangerous non-read endpoint. If this route ever stopped enforcing `locks:simulate` in `src/app/api/simulations/route.ts` and `src/lib/http/routeContext.ts`, a viewer could trigger overlapping workload on demand. A fuller production suite would also test operator success, admin success, and permission drift across every write route.

`src/lib/validation/__tests__/lockSchemas.test.ts` — `rejects lease durations that are too short`

This is worth testing because tiny lease windows are an operational footgun, not just a bad input shape. The Zod boundary in `src/lib/validation/lockSchemas.ts` is preventing a class of production bug where clients submit technically well-formed but unusable lock payloads. A fuller production suite would test max bounds, invalid enums, whitespace-only text, and query-string parsing.

`src/services/__tests__/lockStateTransitions.test.ts` — `rejects renewing a lock after it has already been released`

This is the important state-machine test because delayed or retried clients often replay stale actions. `src/services/lockService.ts` and `src/services/lockStateMachine.ts` must reject that replay or the lifecycle becomes incoherent. A fuller production suite would cover expired-to-renew, double release, reacquire after expiry, and admin override transitions.

`src/services/__tests__/lockOwnershipIsolation.test.ts` — `blocks one operator from releasing another operator's active lock`

This is the right data-isolation test for a non-tenant version of the product. Even without tenant IDs, the lock owner boundary is still a security boundary, and `src/services/lockService.ts` is responsible for enforcing it. A fuller production suite would add admin override success, ownership checks on renew, and cross-resource isolation when many scopes exist at once.
