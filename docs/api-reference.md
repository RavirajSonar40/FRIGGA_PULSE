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

Returns HTTP 200 with `{ monitor }` including configuration and current state. History and analytics remain separate future features.

### PATCH /api/monitors/:id

Accepts a nonempty subset of the creation configuration fields. The merged configuration is validated, and a changed URL is revalidated. Changing interval schedules the next check one new interval from now. Name-only changes preserve monitoring state. Changing the endpoint before history exists resets monitoring state to UNKNOWN, counters to zero and check information to null; it schedules an immediate check unless the interval also changes. A URL change with retained health check or incident history returns 409; create a new monitor for the new endpoint. A concurrent configuration change can also return 409. Returns HTTP 200 with `{ monitor }`.

### POST /api/monitors/:id/pause

Returns HTTP 200 with `{ monitor }`. Sets isPaused to true; the availability status, check schedule, counters and incidents are preserved. Repeated requests leave an already paused monitor intact.

### POST /api/monitors/:id/resume

Returns HTTP 200 with `{ monitor }`. Sets isPaused to false and schedules an immediate check when transitioning from paused. Repeated requests on an active monitor preserve its schedule.

### DELETE /api/monitors/:id

Returns HTTP 204 after deleting owned monitor history and the monitor. Returns 404 for missing or foreign resources. Child deletions precede the parent deletion and are retryable; a database failure returns 500 and may already have removed some history. A retry can complete cleanup while the parent remains. This standalone deployment has no multi-collection transaction guarantee.
