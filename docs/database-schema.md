# Database schema

All collections use explicit names. Model indexes are initialized during API startup.

## users

| Field | Type and constraints |
| --- | --- |
| name | Required trimmed string, 2–80 characters |
| email | Required lowercase trimmed email, unique |
| passwordHash | Required bcrypt hash, excluded from ordinary queries and JSON serialization |
| createdAt, updatedAt | Mongoose timestamps |

Index: `{ email: 1 }` unique. Registration checks for existing email and handles MongoDB duplicate-key errors, including concurrent registrations.

## monitors

| Field | Type and constraints |
| --- | --- |
| userId | Required ObjectId referencing User |
| name | Required trimmed string |
| url | Required HTTP(S) URL without embedded credentials |
| method | GET |
| intervalSeconds | 15, 30, 60, 120 or 300, default 30 |
| timeoutMs | 1000–10000, default 5000 |
| latencyThresholdMs | Positive and below timeoutMs, default 500 |
| failureThreshold | Integer 1–5, default 3 |
| recoveryThreshold | Integer 1–3, default 2 |
| status | UNKNOWN, UP, DEGRADED, DOWN, default UNKNOWN |
| isPaused | Boolean, default false |
| consecutiveFailures, consecutiveSuccesses | Non-negative integers, default 0 |
| firstFailureAt, firstRecoveryAt, lastCheckedAt | Nullable dates |
| lastResponseTimeMs, lastStatusCode | Nullable non-negative numbers |
| lastCheckSuccess, lastCheckSlow | Nullable booleans describing the most recent observation |
| lastErrorType | Nullable normalized error taxonomy |
| pendingObservation | Internal journal containing stable check ID, actual observation, proposed state and transition; hidden from ordinary queries |
| nextCheckAt | Required date, defaults to creation time |
| createdAt, updatedAt | Mongoose timestamps |

Indexes: `{ userId: 1, createdAt: -1 }` for owned monitors and `{ isPaused: 1, nextCheckAt: 1 }` for future scheduling. Pause is independent of availability. Phase 3 validates the complete monitor configuration when changing settings, and uses the document version for optimistic concurrency. Existing history prevents changing the endpoint URL; the API allows a new target only before retained check or incident history exists. Deletion uses retryable child-first cleanup on standalone MongoDB.

## health_checks

| Field | Type and constraints |
| --- | --- |
| monitorId | Required ObjectId referencing Monitor |
| success | Required boolean |
| isSlow | Boolean, default false; true only for successful checks above the captured latency threshold |
| analyticsCommitted | Internal publication flag; new checks are false until their state/incident transition is applied, then true. Legacy missing flags remain eligible unless an unapplied journal references the check. |
| statusCode | Nullable integer, HTTP 100–599 |
| responseTimeMs | Required non-negative number |
| errorType | Nullable short machine-readable string |
| errorMessage | Nullable sanitized generic diagnostic, arbitrary text replaced with a safe message |
| checkedAt | Required date |
| expiresAt | Required date computed from checkedAt plus retention |

Indexes: `{ monitorId: 1, checkedAt: -1 }`, `{ monitorId: 1, checkedAt: -1, _id: -1 }` for deterministic newest-first history and TTL `{ expiresAt: 1 }` with `expireAfterSeconds: 0`. Retention defaults to 30 days via `HEALTH_CHECK_RETENTION_DAYS`. MongoDB deletes expired documents asynchronously. Future uptime analytics are limited to retained history. Response bodies, authorization headers and sensitive request data are excluded from the schema. A stable check ID and the monitor journal make evaluation retryable across partial writes.

## incidents

| Field | Type and constraints |
| --- | --- |
| monitorId | Required ObjectId referencing Monitor |
| status | OPEN or RESOLVED, default OPEN |
| reason | Required trimmed string |
| startedAt | Required first observed failed-check date |
| detectedAt | Required outage-threshold confirmation date |
| recoveredAt | Nullable first success in confirmed recovery sequence |
| resolvedAt | Nullable recovery confirmation date |
| downtimeSeconds | Nullable non-negative number |
| createdAt, updatedAt | Mongoose timestamps |

Indexes: `{ monitorId: 1, startedAt: -1 }` and unique `{ monitorId: 1 }` with partial filter `{ status: "OPEN" }`. MongoDB permits only one open incident per monitor and allows multiple resolved incidents. Incident identity is stable across retry; observed downtime uses recoveredAt minus startedAt.
