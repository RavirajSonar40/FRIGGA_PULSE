# Testing

Run `npm test` from the repository root after configuring the root environment and starting MongoDB. Stop the local demo service first because the HTTP checker tests bind a controlled fixture to 127.0.0.1:4000. Vitest runs the original health, authentication, database, monitor model/API and URL tests, plus monitoring engine and HTTP checker tests. DNS resolution is mocked in automated monitor tests; real HTTP execution tests use a controlled loopback server.

Integration tests connect using the configured MongoDB server but override the database name with a unique `pulse_test_<random UUID>` database. They initialize all model indexes before running. Cleanup drops only the exact database created by that test run and disconnects. Development data is untouched.

Coverage includes registration, validation, duplicate emails (including concurrent requests), bcrypt hashing, sanitized responses, login, generic credential errors, cookie attributes, session verification and expiry, JWT signature and algorithm restrictions, logout, origin rejection, rate limiting, JSON validation, monitor constraints, real unique and partial indexes, TTL configuration and error sanitization.

## Phase 2 verification

- Vitest: 3 test files, 46 tests passed.
- Vite production build: succeeded.
- Environment validation: passed.
- Live MongoDB connectivity, collection indexes and health endpoint: verified.
- Browser smoke test: unauthenticated redirect, registration, dashboard access, session restoration after refresh, logout, login and protected route rejection after logout all passed using a dedicated database. The disposable database was removed after verification.
- Production cookie configuration: Secure, HttpOnly, SameSite=Lax and the configured expiration verified.
- npm audit: 0 vulnerabilities.

## Phase 3 verification

- Vitest: 5 test files, 143 tests passed, including all 46 existing tests.
- Monitor API tests cover defaults, validation, search/pagination and filters, ownership in both directions, partial configuration validation, URL history restrictions, idempotent pause/resume, cleanup and retry after partial failure, quota enforcement and origin protection.
- URL security tests cover public protocols and literal addresses, prohibited hostnames and IP ranges (including mapped IPv6), mixed DNS responses, empty answers, DNS errors and development-only demo allowlisting. DNS resolution is mocked.
- Production build: succeeded.
- Environment validation and MongoDB connectivity: passed.
- Browser smoke test using an isolated database: creation with real DNS validation, listing, search and pause-state filtering, editing, pause, resume, confirmed deletion and logout all passed. The disposable database was removed after verification.
- npm audit: 0 vulnerabilities.

## Phase 4 verification

- Vitest: 7 test files, 184 tests passed, including all 143 existing tests.
- HTTP execution tests cover successful, slow, redirect and error responses, timeout, cancellation, DNS failures, mixed DNS responses, pinned destinations, Host and TLS certificate identity configuration, normalized TLS errors, connection failures, stream disposal and the development-only demo exception.
- Scheduler and integration tests cover bounded capacity, overlap prevention, due and paused monitor selection, restart scheduling, database errors, persistence metadata and retention, partial write failures, shutdown, lifecycle cancellation, cleanup, ownership and history pagination.
- Environment validation, production build and npm audit passed (0 vulnerabilities).

### Actual local demo observations

The following were persisted during live checks with a 15-second completion interval, 3000 ms timeout and 500 ms latency threshold:

| Execution | HTTP status | Latency | Result |
| --- | ---: | ---: | --- |
| Scheduled healthy | 200 | 21.38 ms | Successful |
| Scheduled slow | 200 | 1317.32 ms | Successful, slow |
| Scheduled down | 503 | 6.61 ms | Failed, HTTP_ERROR |
| Manual down | 503 | 5.00 ms | Failed, HTTP_ERROR |
| Scheduled after resume | 200 | 2.04 ms | Successful |

The history count remained four over a 17-second pause. After resume and backend restart, historical observations remained available and scheduler execution restarted from the persisted next-check time. A further 17-second observation window increased the persisted count from 14 to 15. The browser rendered real check history with confirmed availability UNKNOWN, and a manual check from the browser returned HTTP 201. Browser deletion returned HTTP 204. The database contained zero related monitor, health check or incident records immediately and 17 seconds after deletion. The isolated smoke database was removed after verification.

## Phase 5 verification

- Vitest: 9 test files, 201 tests passed. All 184 previous tests remain, with three assertions updated for intentional availability/pause behavior changes. The 17 additional cases cover pure transitions, threshold confirmation, interrupted recovery, policy blocks, monitoring gaps, bounded counters, stable incident identity, partial write reconciliation, stale observations, lifecycle resets and incident API ownership/pagination.
- Environment validation and Vite production build passed. npm audit reported 0 vulnerabilities.
- Real scheduled and manual monitoring with the loopback demo service confirmed the following sequence using failure and recovery thresholds of 2.

| Observation | Confirmed state | Evidence |
| --- | --- | --- |
| Scheduled HTTP 200, 3.66 ms | UP | Successful observation |
| First HTTP 503, 2.88 ms | UP | One unconfirmed failure |
| Second HTTP 503, 2.16 ms | DOWN | Incident opened; detection delay 15.460 s |
| Slow HTTP 200, 1003.26 ms | DOWN | Recovery progress 1/2 |
| Healthy HTTP 200, 2.39 ms | UP | Incident resolved; observed downtime 16.934 s |

Additional failures during the first outage preserved the original incident. A subsequent outage opened a distinct incident, which remained OPEN when paused. Resuming with healthy mode resolved that second incident after two scheduled successes, with 81.199 s observed downtime including the pause and 15.113 s recovery confirmation delay. The real browser rendered both incident statuses, status filtering, timestamps, progress, paused state, and the open incident detail refreshed to RESOLVED. API deletion removed the monitor and all related health checks and incidents. The dedicated smoke database was removed after verification.
