# Pulse

**API monitoring and uptime tracking for public HTTP(S) endpoints.**

Pulse lets users register endpoints, run scheduled health checks, measure response time, confirm availability changes, open incidents after consecutive failures, and review check-based uptime and incident history. It detects availability and performance problems; it does not perform root-cause analysis or automatic remediation.

## Live demo

- Deployed application: [Pulse](https://frigga-pulse-lgvf.onrender.com)
- API health: [Pulse health endpoint](https://frigga-pulse-lgvf.onrender.com/api/health)
- Demo controls: [Pulse demo service](https://pulse-demo-88rq.onrender.com/)
- Demo monitor target: [Demo health endpoint](https://pulse-demo-88rq.onrender.com/health)

## Features

### Auth & security

- Registration, login, logout and session restoration
- bcrypt password hashing and JWT-in-HTTP-only-cookie sessions
- Server-side ownership checks, Zod validation, rate limiting, Helmet, CORS and origin rejection

### Monitor management

- Create, list, search, edit, pause, resume and delete monitors
- Configurable interval, timeout, latency threshold, failure threshold and recovery threshold
- Public HTTP(S) URL validation and per-user monitor limit

### Health checks & scheduler

- In-process scheduler with completion-based scheduling
- Manual and scheduled checks share a bounded worker capacity
- Native Node HTTP(S) checks with DNS validation, IP pinning and a deadline covering DNS through response headers
- Response-time measurement and slow-success classification

### Incidents

- Consecutive-failure confirmation and incident opening
- Consecutive-success recovery confirmation and incident resolution
- Incident list, detail, status filtering and observed downtime/delay timestamps

### Analytics & dashboard

- Dashboard overview and per-monitor analytics
- 1h, 24h, 7d and 30d ranges; UTC buckets and retention clipping
- Check-based uptime, latency statistics and approximate P95
- “No data” states instead of fabricated 100% uptime or zero latency

### UI/UX

- Responsive React dashboard, monitor and incident pages
- Desktop sidebar and mobile navigation drawer
- Loading, empty and error states, confirmation dialogs and accessible controls
- Development-only loopback demo control panel

## Tech stack

| Area | Technology |
| --- | --- |
| Frontend | React 19, React Router 7, Vite 7, Axios, Recharts, Tailwind CSS 4 |
| Backend | Node.js, Express 5 |
| Database | MongoDB 8 via Mongoose 9 |
| Auth | bcrypt, JSON Web Tokens, HTTP-only cookies |
| Testing | Vitest, Supertest |
| Tooling | npm workspaces, Docker Compose, concurrently |
| AI tool | Code0 — see [AI Development Experience](#ai-development-experience-code0) |

## Architecture

```mermaid
flowchart LR
    Browser[React client] -->|Axios + cookie| API[Express API]
    API --> Auth[Auth module]
    API --> Monitor[Monitor service]
    API --> Incident[Incident service]
    API --> Analytics[Analytics service]
    Auth --> DB[(MongoDB)]
    Monitor --> DB
    Incident --> DB
    Analytics --> DB
    Scheduler[In-process scheduler] --> Engine[Monitoring engine]
    Engine --> Checker[HTTP checker]
    Checker -->|validated public HTTP(S)| Target[Registered endpoint]
    Engine --> Monitor
    Engine --> Incident
    Engine --> DB
```

### Folder structure

```text
pulse/
├── client/                 # React/Vite frontend
│   └── src/
│       ├── pages/          # Dashboard, monitors, incidents, auth
│       ├── components/     # Shared UI and feature components
│       ├── services/       # Axios API clients
│       └── hooks/          # Auth, monitor and analytics hooks
├── server/
│   ├── src/
│   │   ├── modules/       # Auth, monitors, incidents, analytics
│   │   ├── monitoring/    # Scheduler, engine, worker, checker, evaluator
│   │   ├── security/      # URL validation and session helpers
│   │   └── server.js      # Database startup and process lifecycle
│   ├── scripts/           # Disposable Phase 8 verification script
│   └── tests/             # Unit and integration tests
├── demo-service/          # Development-only loopback HTTP fixture
├── docs/                  # Architecture, API, security and verification docs
└── package.json           # npm workspace scripts
```

### Scheduled check to incident

1. The scheduler selects due, unpaused monitors that have available shared capacity.
2. The monitoring worker re-reads the monitor, checks eligibility and reserves its next schedule.
3. The HTTP checker resolves the hostname again, rejects private/non-public answers, pins a validated address and performs a deadline-bound request.
4. The worker records the observation and evaluates the state machine against the configured thresholds.
5. At the failure threshold, the worker stages an incident transition in the monitor’s pending-observation journal.
6. The worker writes the health check and incident, applies the staged monitor state, and marks the observation analytics-committed.
7. A partial write leaves the journal for bounded reconciliation on restart or the next eligible action.

```mermaid
sequenceDiagram
    participant Scheduler
    participant Engine
    participant MongoDB
    participant Checker
    participant Target
    Scheduler->>Engine: Due monitor ID
    Engine->>MongoDB: Re-read monitor + reserve schedule
    Engine->>Checker: Run deadline-bound check
    Checker->>Target: Resolve DNS, pin IP, GET
    Target-->>Checker: Status + headers
    Checker-->>Engine: Success/failure observation
    Engine->>MongoDB: Stage journal + write check
    Engine->>MongoDB: Open/resolve incident + apply state
```

### Data relationships

```mermaid
erDiagram
    USERS ||--o{ MONITORS : owns
    MONITORS ||--o{ HEALTH_CHECKS : produces
    MONITORS ||--o{ INCIDENTS : records
    USERS {
        ObjectId _id PK
    }
    MONITORS {
        ObjectId _id PK
        ObjectId userId FK
    }
    HEALTH_CHECKS {
        ObjectId _id PK
        ObjectId monitorId FK
    }
    INCIDENTS {
        ObjectId _id PK
        ObjectId monitorId FK
    }
```

## Key design decisions

- **SSRF protection:** URL validation checks protocol, credentials, hostnames and every DNS answer; execution re-resolves and pins a validated address. Redirects are not followed, and the exact loopback demo URL is allowed only in development when explicitly enabled.
- **Check-based uptime:** Uptime is successful eligible checks divided by eligible checks. Slow successes remain successful, security-blocked observations are excluded, and a range with no data remains “No data.”
- **Confirmed states:** `UNKNOWN`, `UP`, `DEGRADED` and `DOWN` separate observed result from confirmed availability. A first failure or slow success does not silently rewrite the confirmed state.
- **Thresholds and resets:** Consecutive failures open an incident only at the configured threshold; consecutive successes resolve it. A failure interrupts recovery, and a gap larger than twice the interval plus timeout resets incomplete counters.
- **Pending-observation journal:** The monitor stores a durable, stable observation identity and proposed state before child writes. Startup reconciliation retries partial writes without replaying missed intervals or duplicating incidents.
- **Shared concurrency limit:** Scheduled and manual work use the same process-local capacity and per-monitor coordination, preventing overlap and avoiding an unbounded queue.
- **Retention cleanup:** Health-check documents expire after `HEALTH_CHECK_RETENTION_DAYS`; analytics and incident queries use the retained data and clip ranges to that limit.

```mermaid
stateDiagram-v2
    [*] --> UNKNOWN
    UNKNOWN --> UP: successful fast check
    UNKNOWN --> DEGRADED: successful slow check
    UNKNOWN --> DOWN: failure threshold reached
    UP --> DEGRADED: successful slow check
    UP --> DOWN: failure threshold reached
    DEGRADED --> DOWN: failure threshold reached
    DOWN --> DOWN: failure or recovery in progress
    DOWN --> UP: recovery threshold reached after fast success
    DOWN --> DEGRADED: recovery threshold reached after slow success
    DOWN --> UNKNOWN: diagnostic/internal failure
    note right of DOWN
      A failure interrupts recovery.
      An excessive observation gap resets
      incomplete failure/success counters.
    end note
```

## Setup and installation

Prerequisites:

- Node.js 22.12.0 or newer and npm
- MongoDB local via Docker Compose, or a MongoDB Atlas/managed URI
- Git

Clone and install:

```powershell
git clone https://github.com/RavirajSonar40/FRIGGA_PULSE.git
Set-Location FRIGGA_PULSE
npm ci
```

Create local environment files:

```powershell
Copy-Item .env.example .env
Copy-Item client/.env.example client/.env
$jwtSecret = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
(Get-Content .env) -replace '^JWT_SECRET=.*$', "JWT_SECRET=$jwtSecret" | Set-Content .env
```

Root `.env` variables:

| Variable | Description |
| --- | --- |
| `PORT` | API port; example `5000` |
| `CLIENT_ORIGIN` | Exact comma-separated frontend origin(s); example `http://localhost:5173` |
| `MONGO_INITDB_ROOT_USERNAME` | Docker MongoDB root username |
| `MONGO_INITDB_ROOT_PASSWORD` | Docker MongoDB root password |
| `MONGODB_URI` | MongoDB connection URI, including `authSource=admin` for the Docker example |
| `JWT_SECRET` | Required random secret of at least 32 characters |
| `JWT_EXPIRY_SECONDS` | JWT lifetime in seconds; example `86400` |
| `BCRYPT_COST` | bcrypt cost; example `12` |
| `HEALTH_CHECK_RETENTION_DAYS` | Health-check TTL in days; example `30` |
| `MAX_MONITORS_PER_USER` | Per-user monitor limit; example `20` |
| `ALLOW_DEMO_SERVICE` | Permit only the exact development demo URL; example `false` |
| `MONITORING_ENABLED` | Enable scheduled polling; example `true` |
| `MONITOR_POLL_INTERVAL_MS` | Scheduler poll interval; example `1000` |
| `MONITOR_MAX_CONCURRENCY` | Shared scheduled/manual worker limit; example `5` |
| `MONITOR_SHUTDOWN_TIMEOUT_MS` | Monitoring shutdown deadline; example `15000` |

The client `.env.example` contains `VITE_API_BASE_URL=http://localhost:5000/api`.

Validate configuration and start local MongoDB:

```powershell
npm run validate:env
docker compose up -d
```

For Atlas or another managed MongoDB, set `MONGODB_URI` in `.env` and skip `docker compose up -d`.

## Running the application

Development mode starts the frontend and backend together:

```powershell
npm run dev
```

Open `http://localhost:5173`. The API health endpoint is `http://localhost:5000/api/health`.

For a production build:

```powershell
$env:VITE_API_BASE_URL = "/api"
$env:NODE_ENV = "production"
npm run build
npm run start -w server
```

The production backend serves `client/dist` and requires `client/dist/index.html`. Set `CLIENT_ORIGIN` to the exact HTTPS public origin and keep `ALLOW_DEMO_SERVICE=false`.

### Demo service

In a separate terminal:

```powershell
npm run demo
```

Set `ALLOW_DEMO_SERVICE=true` in root `.env`, restart the backend, then create a monitor for `http://127.0.0.1:4000/health`. The exception is development-only and limited to that exact URL.

Change the real HTTP response:

```powershell
Invoke-RestMethod -Method Post http://127.0.0.1:4000/mode/healthy
Invoke-RestMethod -Method Post http://127.0.0.1:4000/mode/slow -ContentType application/json -Body '{"delayMs":1500}'
Invoke-RestMethod -Method Post http://127.0.0.1:4000/mode/down
```

To reproduce an outage, create a monitor with a 15-second interval, 5000 ms timeout, 500 ms latency threshold, failure threshold 2 and recovery threshold 2. Set healthy, wait for `UP`, switch to slow for `DEGRADED`, switch to down and wait for the second failure to open `DOWN`, then restore healthy and wait for two successes to resolve the incident.

## Deploying on Render with MongoDB Atlas

Pulse uses one Render Web Service for both the React frontend and Express API. The production API serves the built files in `client/dist`. The controllable demo endpoint is a second Web Service from this same repository.

### 1. Prepare Atlas

Create an Atlas database user and copy the cluster's **Drivers / Node.js** connection string. Replace its password placeholder with that user's password. Keep the full URI private. In Atlas **Network Access → IP Access List**, add the outbound IP ranges shown under **Connect → Outbound** on the Pulse Render service. Add every listed range; your own computer's IP alone will not allow Render to connect.

### 2. Deploy Pulse

In Render, create a **Free Web Service** connected to this repository's `main` branch. Leave **Root Directory** blank so npm workspaces use the repository root. Set:

| Setting | Value |
| --- | --- |
| Language | Node |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm run start -w server` |
| Health Check Path | `/api/health` |

Add these environment variables in Render before the successful deploy:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `PORT` | `10000` |
| `VITE_API_BASE_URL` | `/api` |
| `MONGODB_URI` | Atlas connection string with database-user credentials |
| `JWT_SECRET` | Random secret of at least 32 characters |
| `CLIENT_ORIGIN` | Exact HTTPS URL assigned to this Pulse service, with no trailing slash |
| `ALLOW_DEMO_SERVICE` | `false` |

Render shows the service URL after creating the service, even if its first start fails. Copy that URL into `CLIENT_ORIGIN`, then save the variable and redeploy. The frontend and API share that origin; the API is under `/api`. `NODE_ENV=production` makes npm omit build tools by default, so the build command explicitly includes dev dependencies. Generate a secret locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and never commit it. Once live, open the site and `/api/health`, then test registration and monitor creation.

### 3. Deploy the controllable demo endpoint

Create **another Free Web Service** from the same repository and `main` branch. Leave **Root Directory** blank and set:

| Setting | Value |
| --- | --- |
| Language | Node |
| Build Command | `npm ci --include=dev` |
| Start Command | `npm run start -w demo-service` |

Set `NODE_ENV=production`, `PORT=10000` and a separate random `DEMO_CONTROL_TOKEN` of at least 32 characters. Keep the token private. Do not use `/health` as this service's Render health-check path because the demo intentionally returns HTTP 503 in Down mode; use `/` if configuring a health check.

After it is live, open the demo service's homepage (`https://<demo-service>.onrender.com/`) to choose Healthy, Slow or Down. Its control buttons prompt for `DEMO_CONTROL_TOKEN`. In Pulse, create a monitor for `https://<demo-service>.onrender.com/health`. The demo URL is public, so Pulse's normal public-URL validation accepts it. Keep `ALLOW_DEMO_SERVICE=false` on the Pulse service; the local `127.0.0.1` exception does not apply to the deployed demo.

Render Free services spin down when idle. Scheduled monitoring pauses while Pulse sleeps, and the demo service's in-memory mode resets to Healthy when it restarts. This setup is useful for an interactive demonstration, not continuous uptime measurement.

## Testing

Run the server test suite from the repository root:

```powershell
npm test
```

The current run passed **12 test files and 217 tests**. Coverage includes auth, validation, bcrypt, JWT/cookies, ownership, monitor constraints, URL/DNS/SSRF protections, HTTP execution, scheduler behavior, state transitions, incident persistence, analytics aggregation, retention and production environment checks.

The app was also verified with browser smoke checks against an isolated database, including registration, session restoration, protected-route behavior, monitor creation/edit/pause/resume/delete, incident opening/recovery, analytics and responsive layouts. The disposable live verification script is:

```powershell
node --env-file=.env server/scripts/verify-phase8.mjs
```

Run it only against a local test MongoDB and with port 4000 free. It creates and removes an isolated database. See [testing notes](docs/testing.md).

## API overview

All `/api/monitors`, `/api/incidents` and `/api/analytics` routes require the session cookie.

| Method | Path | Purpose | Auth |
| --- | --- | --- | --- |
| `GET` | `/api/health` | API health check | No |
| `POST` | `/api/auth/register` | Register and create session | No |
| `POST` | `/api/auth/login` | Login and create session | No |
| `GET` | `/api/auth/me` | Restore current user | Yes |
| `POST` | `/api/auth/logout` | Clear session cookie | No |
| `POST` | `/api/monitors` | Create monitor | Yes |
| `GET` | `/api/monitors` | List/search monitors | Yes |
| `GET` | `/api/monitors/:id` | Monitor details | Yes |
| `PATCH` | `/api/monitors/:id` | Update monitor | Yes |
| `POST` | `/api/monitors/:id/check` | Run manual check | Yes |
| `GET` | `/api/monitors/:id/checks` | Check history | Yes |
| `GET` | `/api/monitors/:id/analytics` | Monitor analytics | Yes |
| `POST` | `/api/monitors/:id/pause` | Pause scheduled checks | Yes |
| `POST` | `/api/monitors/:id/resume` | Resume scheduled checks | Yes |
| `DELETE` | `/api/monitors/:id` | Delete monitor and child records | Yes |
| `GET` | `/api/incidents` | List incidents | Yes |
| `GET` | `/api/incidents/:id` | Incident detail | Yes |
| `GET` | `/api/analytics/overview` | Dashboard overview | Yes |

See the [API reference](docs/api-reference.md) for query parameters and response shapes.

## Screenshots

![Pulse dashboard](docs/screenshots/application/dashboard.jpg)

*Dashboard overview with real monitor and analytics data.*

![Monitor details](docs/screenshots/application/monitor-details.jpg)

*Monitor details, check history and analytics.*

![Open incident](docs/screenshots/application/open-incident.jpg)

*A confirmed open incident.*

![Resolved incident](docs/screenshots/application/resolved-incident.jpg)

*Resolved incident timeline.*

![Mobile dashboard](docs/screenshots/application/mobile-dashboard.jpg)

*Responsive dashboard at a mobile viewport.*

## Security

Pulse uses bcrypt password hashes, signed HS256 JWTs in HTTP-only `SameSite=Lax` cookies, process-local auth/manual-check rate limits, Helmet, credentialed CORS, origin rejection, bounded JSON parsing, Zod input validation and server-side ownership checks. URL checks and execution-time IP pinning reduce SSRF exposure. See the [internal security review](docs/security-review.md) for scope, findings and production boundaries.

## Known limitations

- The scheduler is process-local and the deployment supports one backend instance; there is no distributed lock or queue.
- No email, external alerting or push notification is implemented.
- There is no automated frontend test suite.
- Check-based uptime is an observation estimate, not continuous or fixed-rate availability.
- Frequent manual checks can bias the sample set.
- MongoDB writes span multiple collections and are not atomic; the journal supports reconciliation but not exactly-once delivery.
- A crash before the observation journal is staged can lose that observation.
- MongoDB TTL deletion is asynchronous.
- The demo service uses in-memory state and resets to Healthy when it restarts.
- The monitor quota is checked before insertion, so concurrent creations can exceed it.

## Future improvements

- Add configurable email/webhook alerts and notification delivery history.
- Move scheduling to a durable queue/leader election for multiple backend instances.
- Add frontend unit and end-to-end tests.
- Add rollups or a time-series store for high-volume analytics.
- Add richer diagnostic categories and external status integrations.

## AI Development Experience (Code0)

I used the **Code0 VS Code extension** during the review and hardening phase of Pulse, mainly to understand and audit the code, find edge cases, and add test coverage. I treated Code0 as a reviewer and assistant, not as a source of code I accept blindly. Every finding was checked against the real code or by running tests, and I only kept changes I could explain.

### Code0 tasks

#### 1. Reviewing the check flow (PR Reviewer)

- **What I asked:** Trace how a check moves from the scheduler to an incident.
- **How Code0 helped:** It produced a four-stage walkthrough (scheduler, checker, journal, incident) with links to the relevant files.
- **What I verified:** I read each linked file and traced the flow myself. This walkthrough is the basis of the Architecture section above.
- **Outcome:** Clear documentation of the scheduler, observation journal, and incident evaluation.

#### 2. Incident edge-case review (Bug Hunter)

- **What I asked:** Look for consistency problems in the incident logic.
- **How Code0 helped:** It raised four candidate issues: analytics dropping an open incident during a pending recovery write, incident endpoints briefly disagreeing with monitor state during a partial write, a stale snapshot risk when two engines share a database, and the recovery-gap boundary.
- **What I verified:** I reproduced the first three with model stubs against the real service code and checked the recovery-gap boundary directly on the evaluator (a success at exactly 65,000 ms still resolves; at 65,001 ms a fresh recovery streak starts). The 10 MongoDB-backed integration tests passed, including partial-write reconciliation and pause/resume. The two-engine case is verified only at the staging path, not in a real two-engine MongoDB run.
- **Outcome:** The findings are documented under Known Limitations rather than patched in a rush.

#### 3. Timeout regression test (Test Writer)

- **What I asked:** Add a test proving a timeout can complete a failure streak and open an incident.
- **How Code0 helped:** It wrote a test where a monitor one failure short of its threshold receives a `TIMEOUT`, moves to `DOWN`, and opens an incident with reason `TIMEOUT` and the expected timestamps.
- **What I verified:** I removed `TIMEOUT` from the failure set in an in-memory copy of the evaluator and confirmed the new test fails. 85 focused unit tests pass.
- **Outcome:** One new regression test in `stateEvaluator.test.js`, which was the only file edited in this review.

#### 4. SSRF protection review (Security Reviewer)

- **What I asked:** Review the SSRF controls for bypasses.
- **How Code0 helped:** It checked blocked IPv6 and IPv4-mapped addresses, decimal IPv4 normalization, mixed public/private DNS answers, IP pinning, and redirects to private addresses (3xx responses are classified `HTTP_REDIRECT` and never followed).
- **What I verified:** I confirmed the existing tests pass and that the same validator is used at monitor creation and at check time. Code0 noted that the checker's own tests have no dedicated decimal-IPv4 case since it shares the validator.
- **Outcome:** No confirmed bypass found.

#### 5. Documentation review (PR Reviewer)

- **What I asked:** Review the README and code comments for accuracy.
- **How Code0 helped:** It found that the README did not say every observation is journaled, did not describe the direct move from `UP` to `DEGRADED` on a slow success, and mixed up check-data retention with incident history.
- **What I verified:** I checked each point against the code before editing.
- **Outcome:** README corrected, and the persistence comment now states that the commit flag controls analytics visibility.

### Where Code0 fell short

- The MongoDB-backed integration tests could not run until I fixed my local MongoDB setup, so that part of the review depended on me.
- One finding (two engines sharing a database) is verified only at the staging path.

### My approach to AI-generated code

I used Code0 to speed up understanding and review, not to replace it. I read the code it pointed to, reproduced its findings with tests or stubs, broke the code on purpose to confirm tests fail when they should, and only kept changes I can explain.

Author: Raviraj Sonar
