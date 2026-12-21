# API reference

All endpoints are prefixed with `/api`. Unknown routes return HTTP 404. Errors contain an `error` string and validation errors may also contain a `fields` object keyed by field name.

## GET /api/health

Returns HTTP 200 with `status: ok`, `application: up`, and `database: connected` when Mongoose is connected. Returns HTTP 503 with `status: degraded`, `application: up`, and `database: disconnected` otherwise.

## POST /api/auth/register

JSON request: `{ name, email, password }`. Name is trimmed (2–80 characters), email normalized, password at least 8 characters and at most 72 UTF-8 bytes.

- 201: `{ user: { id, name, email, createdAt, updatedAt } }` and a session cookie.
- 400: Invalid input.
- 409: Email already registered.
- 415: Unsupported content type.
- 429: Too many credential attempts.

## POST /api/auth/login

JSON request: `{ email, password }`.

- 200: Same sanitized user shape and session cookie.
- 400: Invalid input.
- 401: Generic invalid email or password response.
- 415: Unsupported content type.
- 429: Too many credential attempts.

## GET /api/auth/me

- 200: Same sanitized user shape if the cookie contains a valid JWT and the user exists.
- 401: Missing, invalid, expired or unsupported credentials.

## POST /api/auth/logout

JSON request may be empty. Returns HTTP 200 with `{ message: "Logged out" }` and clears the session cookie, including expired sessions.

Browser clients must include credentials and use a configured allowed frontend origin. State-changing requests with untrusted origins return 403. Authentication responses specify `Cache-Control: no-store`. JWTs are returned only through an HTTP-only cookie named `pulse_session`.

## Monitor management

All monitor routes require the authenticated cookie. Each resource query includes the current user's ID. Monitor IDs must be 24 hexadecimal characters. Unknown or foreign IDs return 404 and invalid IDs return 400. Monitor responses specify `Cache-Control: no-store`.

### POST /api/monitors

Request fields: required `name` (1–120 trimmed characters), `url` (HTTP(S), up to 2048 characters); optional `intervalSeconds` (15, 30, 60, 120, 300; default 30), `timeoutMs` (1000–10000; default 5000), `latencyThresholdMs` (positive and below timeout; default 500), `failureThreshold` (integer 1–5; default 3), and `recoveryThreshold` (integer 1–3; default 2).

Returns HTTP 201 with `{ monitor }`. The API derives userId from authentication, sets GET, UNKNOWN, zero counters, null check information and nextCheckAt to the current time. Invalid configuration, unknown fields and unsafe URLs return 400. The per-user limit (20 by default) returns 409 when reached. Creation performs DNS validation only.

### GET /api/monitors

Optional query parameters:

| Parameter | Values/default |
| --- | --- |
| page | 1–1000000; default 1 |
| limit | 1–100; default 10 |
| search | Literal case-insensitive name or URL substring, up to 120 characters |
| status | UNKNOWN, UP, DEGRADED, DOWN |
| isPaused | true or false |
| sort | newest or oldest; default newest |

Returns HTTP 200 with `{ monitors: [], pagination: { page, limit, total, totalPages } }`. Sorting uses createdAt and _id in matching directions. No matches return an empty list with total and totalPages equal to 0.

### GET /api/monitors/:id

Returns HTTP 200 with `{ monitor }` including configuration, confirmed availability and latest observation fields (lastCheckedAt, lastResponseTimeMs, lastStatusCode, lastCheckSuccess, lastCheckSlow, lastErrorType). History is exposed separately below.

### PATCH /api/monitors/:id

Accepts a nonempty subset of the creation configuration fields. The merged configuration is validated, and a changed URL is revalidated. Changing interval schedules the next check one new interval from now. Changes to interval, timeout, latency, failure or recovery thresholds reset incomplete tracking while preserving confirmed availability and incidents. Name-only changes preserve monitoring state. Changing the endpoint before history exists resets monitoring state to UNKNOWN, counters to zero and check information to null; it schedules an immediate check unless the interval also changes. A URL change with retained health check or incident history returns 409; create a new monitor for the new endpoint. A concurrent configuration change can also return 409. Returns HTTP 200 with `{ monitor }`.

### POST /api/monitors/:id/pause

Returns HTTP 200 with `{ monitor }`. Sets isPaused to true; confirmed availability, current check schedule and incidents are preserved, and incomplete failure/recovery tracking is reset on the transition. In-flight checks are cancelled before persistence or allowed to finish persistence before pausing. Repeated requests leave an already paused monitor intact.

### POST /api/monitors/:id/resume

Returns HTTP 200 with `{ monitor }`. Sets isPaused to false, resets tracking and schedules an immediate check when transitioning from paused. Repeated requests on an active monitor preserve its schedule and tracking.

### DELETE /api/monitors/:id

Returns HTTP 204 after cancelling or awaiting in-flight monitoring and deleting owned monitor history and the monitor. Returns 404 for missing or foreign resources. Child deletions precede the parent deletion and are retryable; a database failure returns 500 and may already have removed some history. A retry can complete cleanup while the parent remains. This standalone deployment has no multi-collection transaction guarantee.

### POST /api/monitors/:id/check

Requires authentication and ownership. Executes the same checks as scheduled jobs and returns HTTP 201 with `{ check }` after normal persistence. The check contains monitorId, success, isSlow, statusCode, responseTimeMs, checkedAt, errorType, errorMessage and expiresAt. Target HTTP errors (including 503) and network/security failures are monitoring observations and can return HTTP 201 with success=false. An internal engine or database failure returns an API error rather than a target outage record.

- 400: Invalid monitor ID.
- 401: Authentication required.
- 404: Missing or foreign monitor.
- 409: Paused, executing, being modified, or cancelled check.
- 429: Shared capacity exhausted or manual rate limit (20 per user per minute).
- 503: Engine stopping.

### GET /api/monitors/:id/checks

Requires authentication and ownership. Query parameters page (default 1, maximum 1000000) and limit (default 10, maximum 100). Returns HTTP 200 with `{ checks, pagination: { page, limit, total, totalPages } }`, newest checkedAt and _id first. Each check contains sanitized diagnostics. No raw network error text, request secrets or body data are returned.

HTTP 2xx is successful, including slow responses above the configured latency threshold. HTTP 3xx is classified HTTP_REDIRECT, 4xx/5xx HTTP_ERROR, and non-HTTP failures use TIMEOUT, DNS_ERROR, CONNECTION_REFUSED, CONNECTION_RESET, TLS_ERROR, SSRF_BLOCKED or NETWORK_ERROR. Consecutive target failures and recovery observations drive incident transitions. SSRF_BLOCKED preserves confirmed availability and clears incomplete tracking.

## Incident history

All endpoints require authentication. List requests support page (default 1, maximum 1000000), limit (default 10, maximum 100), status (OPEN or RESOLVED), and sort (newest or oldest, default newest). Sorting uses startedAt and _id in matching directions.

- GET /api/incidents additionally accepts monitorId. Returns HTTP 200 with `{ incidents, pagination: { page, limit, total, totalPages } }`. An unowned monitor filter returns an empty collection.
- GET /api/incidents/:id returns HTTP 200 with `{ incident }`, or 404 for missing or foreign incidents.
- GET /api/monitors/:id/incidents returns a paginated collection for an owned parent, or 404 for missing or foreign monitors.

Each incident includes reason, status, startedAt, detectedAt, recoveredAt, resolvedAt, downtimeSeconds and monitor information containing _id, name and sanitized endpoint origin. The server validates ObjectId and query parameters; invalid input returns 400.

## Analytics

All routes require authentication. Monitor-specific routes return 404 for missing/foreign monitors. Query `range` accepts 1h, 24h (default), 7d and 30d only; unsupported inputs and unknown parameters return 400. The effectiveRange object contains requestedStart, start, end, range, bucketMs, retentionDays and retentionLimited. Timestamps are UTC; the interval is [start, end), clipped to retention. All percentage and latency values are numeric or null.

### GET /api/analytics/overview

Returns totalMonitors, activeMonitors, pausedMonitors, upMonitors, degradedMonitors, downMonitors and unknownMonitors (availability counts include active monitors only), common monitoring and incident metrics and up to 20 newest monitorSummaries. Each summary contains ID, name, sanitized endpoint origin, current status, pause state, latest observation, response time, last checked timestamp, check-based uptime and open incident indicator.

### GET /api/monitors/:id/analytics

Returns totalChecks, eligibleChecks, successfulChecks, failedChecks, slowChecks, healthyChecks, unclassifiedSuccessfulChecks, excludedChecks, uptimePercentage, averageResponseTimeMs, minimumResponseTimeMs, maximumResponseTimeMs, p95ResponseTimeMs, successfulLatencySampleCount, firstObservationAt and lastObservationAt. Incident metrics include incidentsStartedInRange, incidentsResolvedInRange, currentOpenIncident, currentOpenIncidents, averageObservedIncidentDurationSeconds, averageDetectionDelaySeconds and averageRecoveryConfirmationDelaySeconds.

### GET /api/monitors/:id/analytics/latency

Returns chronological buckets with bucketStart, bucketEnd, partial, successfulSampleCount and average/minimum/maximum/approximate P95 response time in milliseconds.

### GET /api/monitors/:id/analytics/uptime

Returns chronological buckets with bucketStart, bucketEnd, partial, totalChecks, eligibleChecks, healthyChecks, slowChecks, failedChecks, excludedChecks, unclassifiedSuccessfulChecks, uptimePercentage and classification.

Bucket widths are 5 minutes (1h), 1 hour (24h), 6 hours (7d) and 1 day (30d). Buckets align to UTC and are clipped at partial range boundaries. Missing buckets have zero samples and null metrics. Classification is NO_DATA for no eligible samples, FAILED for observed target failures, DEGRADED for slow successes with no failures, UNKNOWN for unclassified legacy successes with no known failures/slow observations, and HEALTHY otherwise. A FAILED bucket may include failures below the incident threshold.

Uptime is successful eligible checks / eligible checks × 100 and is null when the denominator is zero. Valid HTTP 2xx responses (slow included) and genuine target failures are eligible; policy-blocked or unclassified non-availability outcomes are excluded. Unpublished checks and unapplied journal entries are omitted. Latency uses successful HTTP observations only; P95 uses MongoDB approximate aggregation. Historical isSlow values are captured at observation time; missing legacy values remain unclassified. Average observed incident duration and recovery confirmation delay use incidents resolved within the range; detection delay uses incidents started within the range. Open incidents are a current metric, independent of the range.
