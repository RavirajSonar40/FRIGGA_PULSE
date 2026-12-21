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

## Phase 6 verification

## Combined Phase 7 verification

- `npm run validate:env` passed. `npm test` passed: 11 files, 215 tests. `npm run build` passed with Vite 7.3.8. `npm audit --audit-level=low` reported zero vulnerabilities after network approval. `git diff --check` passed.
- Browser registration, empty dashboard, monitor creation, UNKNOWN state, scheduled UP, demo slow mode with DEGRADED and 1202.23 ms successful observation, first HTTP 503 with `1 / 2` failures and no incident, second HTTP 503 with DOWN and one OPEN incident, healthy recovery and RESOLVED timeline were observed. The resolved incident showed 22.826 s observed downtime, 7.635 s detection delay and 1.877 s recovery confirmation delay. Browser pause/resume, edit, search, delete, logout and protected route redirect were also observed.
- At viewport widths 375, 768 and 1440 CSS pixels, the document width did not exceed the viewport (375, 753/768 and 1425/1440 respectively). The mobile navigation drawer opened and closed. Browser console error log was empty during the tested workflow.
- Screenshots in `docs/screenshots/application` are genuine browser captures. The monitor was deleted through the UI; direct database verification found zero monitors, health checks and incidents in the isolated database. That named disposable database was then dropped.

### Phase 7 UI completion re-verification

- Added shared layout components (`Sidebar.jsx`, `Header.jsx`) and UI primitives (`PageHeader`, `EmptyState`, `LoadingState`, `ErrorState`, `TimeRangeSelector`, `ConfirmationDialog`), and adopted them across the dashboard, monitor, incident and auth pages.
- `PORT=5000 npm test`: 12 test files, 217 tests passed (including the two Phase 8 production-environment tests). `PORT=5000 npm run validate:env`, `npm run build` (Vite 7.3.8) and `npm audit --omit=dev` (0 vulnerabilities) passed.
- Browser smoke verification against a disposable MongoDB database and the local demo service verified registration, login validation alerts, logout, the empty dashboard, monitor creation, manual check, analytics time-range switching to 1h, pause/resume, the accessible delete dialog (Escape closes it; fits a 375 px viewport), an incident opening and its detail page refreshing live from OPEN to RESOLVED, the incident list, and the mobile navigation drawer.
- DOM width checks against the viewport: 358/375 px at 375 px, 768/768 px at 768 px and 1423/1440 px at 1440 px, with no horizontal page overflow. Tables scroll inside their own containers. Console network responses were limited to the expected initial unauthenticated `/api/auth/me` 401 and post-deletion monitor-detail refresh 404s; no uncaught JavaScript errors were observed.
- The disposable smoke database was dropped and the temporary dev servers were stopped. Screenshots in `docs/screenshots/application` remain the genuine captures from the earlier Phase 7 pass and predate this final component and landing-page polish.

## Phase 7 completion and Phase 8 verification

| Scenario | Method | Result |
| --- | --- | --- |
| Landing, auth, dashboard, monitors, monitor details, incidents, demo panel | Phase 7 actual browser rendering and screenshots | Passed for the recorded paths. |
| 375, 768 and 1440 pixel dashboard widths | Phase 7 browser device metrics and DOM width check | No page-level overflow; mobile menu opened and closed. Other pages were not independently measured at every width. |
| Real healthy, slow and failed responses, incident opening and recovery | Phase 7 browser and Phase 8 live HTTP smoke test | Passed. No fabricated observations. |
| Backend restart while incident OPEN | Phase 8 isolated MongoDB and real HTTP script | Prior checks, DOWN state and one open incident persisted. Scheduler produced a new actual check after restart; recovery resolved the same incident. |
| Cross-user ownership | Phase 8 two-account authenticated HTTP script | Twelve foreign resource operations returned 404; strict body validation returned 400 for a supplied `userId`; foreign incident filtering returned an empty list and the foreign overview showed only its own monitor. |
| Pause, resume, edit, search, deletion and orphan cleanup | Phase 8 live HTTP script and database query | No scheduled checks during a 16.5-second pause; checks resumed, edit/search passed, and zero monitor, `health_checks` and incident records remained after deletion and another scheduler interval. |
| Production configuration | Isolated production-mode subprocess and Express smoke test | Valid HTTPS configuration accepted; HTTP origin, placeholder JWT secret and demo exception rejected. SPA route returned 200, missing asset 404, and `/api/health` retained its API behavior. |

The second Phase 8 live run passed with 5 checks before restart and 8 checks at the post-recovery analytics read: 4 failed checks, 1 slow success, one resolved incident and 16.072 seconds observed downtime. The uniquely named database was dropped. The script is `server/scripts/verify-phase8.mjs`; run it only against a local test MongoDB and free demo port 4000 using `node --env-file=.env server/scripts/verify-phase8.mjs`. It creates its own isolated database name and removes that database in `finally`.

Some security cases are covered by existing deterministic tests rather than a new browser session: URL/DNS/redirect protections, worker capacity, journal partial-write reconciliation, state-machine transitions, ownership and analytics aggregation. The script does not assert a forced journal write failure across a process restart; the existing integration tests exercise reconciliation fault windows. No production deployment was performed.

- Vitest: 11 test files, 215 tests passed, including all 201 prior tests. Added deterministic aggregation and utility tests for successful, failed, slow, excluded and absent observations, approximate P95, historical classification, ranges and partial UTC buckets, retention, incident durations/delays, ownership, deleted monitors, paused history, stable check IDs and failed publication reconciliation.
- Environment validation, production build (5.97 s) and dependency audit passed. The chart bundle is lazy-loaded; npm audit reported zero vulnerabilities.
- Live smoke verification used the existing demo service, an isolated database and manual checks with scheduled polling disabled to keep the sample set deterministic.

| Persisted observation | HTTP status | Latency |
| --- | ---: | ---: |
| Healthy | 200 | 5.86 ms |
| Slow successful | 200 | 1216.50 ms |
| Failure | 503 | 2.15 ms |
| Failure | 503 | 1.51 ms |
| Recovery success | 200 | 1.67 ms |
| Confirming recovery success | 200 | 1.59 ms |

The API returned 6 total and eligible checks, 4 successful, 2 failed, 1 slow and 0 excluded. Check-based uptime was 66.6667% (4/6). Successful latency statistics used 4 samples with mean 306.405 ms, minimum 1.59 ms, maximum 1216.50 ms and approximate P95 1216.50 ms. The one resolved incident had observed duration 0.070 s, detection delay 0.038 s and recovery confirmation delay 0.029 s. The dashboard returned two active monitors, one UP and one UNKNOWN. An empty monitor returned null uptime/latency. The 1h latency response returned 13 buckets and 30d availability returned 31, including no-data periods.

The browser rendered the overview, real latency chart, availability bar, time-range changes and empty-monitor no-data messages. Cross-user analytics access returned 404 and the foreign overview had zero monitors/checks. Restarting the backend preserved the sample count, uptime, average, P95 and incident count. The smoke database was removed after API deletion and verified child-record cleanup.
