# Architecture

The authenticated React routes share `DashboardLayout`, which provides the desktop sidebar, mobile navigation drawer, account controls and page context. The overview, monitor, incident and detail pages call the existing Express API through Axios with cookie credentials. A standalone loopback demo panel serves development controls from the demo service; it changes real HTTP response behavior and is not part of the authenticated product.

Pulse uses a modular monolith with a React client, Express API and MongoDB. Application creation, configuration, database startup and feature modules remain separate. Phase 6 adds on-demand analytics for owned monitors and incidents.

## Authentication flow

1. React sends credentials as JSON using Axios with credentials enabled.
2. Express checks the origin and rate limits registration/login. Zod validates input and bcrypt hashes new passwords or verifies existing hashes.
3. The API issues an HS256 JWT with subject, issuer, audience and expiry. The cookie is HTTP-only, SameSite=Lax, scoped to /api and Secure in production. The JSON response contains sanitized user information.
4. On startup, AuthProvider calls /api/auth/me. Server middleware verifies the JWT and loads the user from MongoDB. ProtectedRoute waits for session restoration before redirecting.
5. Logout clears the cookie and React user state.

JWTs never enter browser storage or response JSON. CORS allows only configured frontend origins and includes credentials. Browser state-changing requests from untrusted origins are rejected. Auth routes do not cache responses. Logs exclude request URLs, bodies, cookies and tokens.

Use same-origin deployment with HTTPS in production. All future user-owned resources must be scoped on the server to the authenticated user's ID. Monitor queries must filter by userId, and health checks and incidents must be accessed through monitors owned by that user.

For a simple production deployment, build the Vite client with `VITE_API_BASE_URL=/api`, then run one continuously active Node server. In production Express serves `client/dist` and an extensionless SPA route fallback alongside `/api`. The demo service is not deployed. `CLIENT_ORIGIN` must be the exact HTTPS origin, and Express does not trust forwarded proxy headers unless deployment code explicitly changes that policy. A private managed MongoDB connection and HTTPS reverse proxy are required; serverless or sleeping hosts cannot provide continuous scheduled checks.

## Monitor management

Express authenticates every monitor endpoint and validates request bodies, IDs and query parameters with Zod. Controllers delegate to the monitor service, which uses only the authenticated user ID in resource queries. Configuration changes use Mongoose optimistic concurrency; pause and resume update only the transitioning state and increment the document version. React uses protected /monitors and /monitors/:id routes and the shared credentialed Axios client.

URL validation parses HTTP(S) endpoints, rejects credentials, fragments and local hostnames, checks all resolved addresses using ipaddr.js, and rejects non-public IP ranges including mapped private addresses and cloud metadata or platform endpoints such as 169.254.169.254 and Azure's 168.63.129.16. Configuration-time DNS resolution has a three-second application deadline. The only optional private destination is http://127.0.0.1:4000/health when ALLOW_DEMO_SERVICE=true and NODE_ENV=development.

The MongoDB deployment is standalone. Deletion removes related health checks and incidents first using idempotent queries, then deletes the owned parent. If a child deletion fails, the parent remains available for a retry; partial cleanup is possible.

## Monitoring engine

- server.js starts the engine after MongoDB connection and index initialization. Importing app.js does not start a scheduler. MONITORING_ENABLED controls scheduled polling; manual checks share the same engine and capacity.
- scheduler.js owns a single timer, prevents polling overlap, queries only available capacity, selects due unpaused monitors in nextCheckAt and _id order, excludes active and mutating IDs, and catches database failures.
- monitoringEngine.js maintains a process-local map of running jobs and per-monitor mutation guards. There is no queue of due jobs. Scheduled and manual jobs share capacity. Only one backend instance should be deployed.
- monitoring.worker.js re-reads the target, validates eligibility, reserves a durable future schedule, runs the checker, and persists one HealthCheck plus latest observation metadata. The engine releases resources in a finally block.
- The backend schedules the next eligible check from the completed observation timestamp plus intervalSeconds. Restart polling recovers persisted schedules without replaying missed intervals.

## HTTP security and execution

httpChecker.js resolves the URL for every check and validates every IP answer against the shared policy, including IPv4-mapped IPv6. It connects directly to a validated numeric IP; the original Host header, TLS SNI and certificate identity are preserved. TLS verification remains enabled. Requests use native Node HTTP(S), a one-use agent, no proxy configuration, no redirect following, and no user authentication headers. Responses are destroyed after headers and no body is stored or read. A single deadline covers DNS, TCP, TLS and response headers; network cancellation destroys requests and late DNS responses are ignored. Monotonic elapsed time measures response latency from initiation until headers.

## Persistence and lifecycle

Before networking, a job writes a provisional nextCheckAt equal to start time plus timeout plus interval. On completion it stages the actual observation, stable check ID, proposed state and incident transition inside the monitor document. The worker writes the health check using that ID with analyticsCommitted=false, creates or resolves the incident idempotently, and atomically applies the staged monitor state with a journal applied flag. It then marks the sample analyticsCommitted=true and clears the journal. A partial unique incident index protects the database from duplicate open incidents. A retry uses the original timestamp, ID and proposed state and skips state application if the applied flag exists. If history, incident, state or publication persistence fails, the staged observation remains for reconciliation before new work. Pending reconciliation runs from persisted schedules after restart, bounded by worker capacity; when scheduled monitoring is disabled, it occurs on manual checks or edits/pause. A crash before staging may lose an actual observation. Multi-collection changes remain visible independently until reconciliation succeeds.

Owned edits, pause, resume and deletion reserve an exclusive per-monitor mutation slot, cancel any active job before persistence, and wait for it to release its slot. If persistence already began, the mutation waits for the writes, then performs its change or cleanup. During the mutation no new check can begin. Cancellation does not write a target failure. Transitioning pause or resume resets incomplete counters and timestamps while preserving confirmed availability and open incidents. Resume schedules an immediate check. Changes to interval, timeout, latency, failure or recovery thresholds reset incomplete tracking. Cosmetic edits preserve tracking. Deletion removes child data and the parent journal under the same guard.

## Availability evaluation

stateEvaluator.js is pure. Successful observations immediately classify non-DOWN monitors as UP or DEGRADED. Failures preserve confirmed status until the configured threshold; the first qualifying failure and threshold observation supply incident startedAt and detectedAt. While DOWN, the recovery sequence counts consecutive successful observations (including slow responses). Failure interrupts recovery. At the recovery threshold, the incident is resolved using the first success and confirming observation timestamps. Observed downtime is the non-negative difference between recoveredAt and startedAt.

SSRF_BLOCKED and unknown non-availability classifications are stored diagnostically while preserving confirmed state and clearing incomplete sequences. Internal failures, cancelled or stale checks never generate outage observations. A gap exceeding twice the configured interval plus timeout resets incomplete tracking when the next observation arrives. Open incidents survive gaps and no missed observations are synthesized. The API exposes the latest observation independently from confirmed availability.

Incidents are read through the authenticated user's owned monitor IDs using bounded pagination. Detail ownership is checked through the parent monitor. Incident responses include monitor name and origin only, avoiding endpoint query strings and paths.

## Analytics

The analytics module first resolves the authenticated user's monitor IDs. Health-check aggregation matches those IDs, a single UTC half-open effective range and retained/committed records before grouping. A MongoDB facet produces overview totals and per-monitor summaries without querying each monitor separately. The existing monitorId/checkedAt indexes support range scans. Incident aggregation filters owned monitor IDs and relevant start/resolution timestamps or currently open status. The existing monitor indexes and partial open index remain unchanged.

New observations are published to analytics only after state and incident evaluation. Legacy observations without an analyticsCommitted flag are included unless their ID is in an unapplied journal. Unpublished health checks and incident transitions in unapplied journals are excluded. A journal whose state was applied but publication failed is retried without incrementing counters. Standalone reads can reflect different collection versions during concurrent writes; the API uses a common reference time but no cross-collection snapshot guarantee.

MongoDB computes latency averages, min/max and P95 (approximate t-digest, bounded memory), and UTC dateTrunc groups historical time buckets. Node fills the small bounded bucket series after aggregation. No raw historical result set is loaded into the application. On-demand queries scan matching retained observations and may become expensive as monitoring volume grows; no rollups or extra infrastructure are used.

Shutdown stops polling, rejects new checks, cancels active networking and waits for jobs within the configured deadline before disconnecting MongoDB. The process exits on exceeded shutdown deadline.

Configuration-time validation alone cannot prevent DNS rebinding. Execution-time address validation and pinning prevent a second uncontrolled DNS resolution. Production deployments still require outbound network restrictions and should isolate the monitoring process from infrastructure and sensitive network destinations.
