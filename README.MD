# Pulse

Pulse is an API monitoring and uptime tracking platform with a dark, responsive operations dashboard, secure HTTP checks, confirmed outage detection, incident timelines and check-based analytics.

## Prerequisites

- Node.js 22.12+ (Node.js 24 recommended) and npm
- Docker with Docker Compose and a running Docker engine
- Git

## Local setup

From the repository root, run these PowerShell commands for a fresh setup:

```powershell
npm ci
Copy-Item .env.example .env
Copy-Item client/.env.example client/.env
$jwtSecret = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
(Get-Content .env) -replace '^JWT_SECRET=.*$', "JWT_SECRET=$jwtSecret" | Set-Content .env
npm run validate:env
docker compose up -d
npm run dev
```

Keep an existing local .env and add missing Phase 2 variables if upgrading. Never commit the JWT secret or MongoDB credentials. Set the MongoDB username and password in the root .env and ensure MONGODB_URI matches them. Use URL-encoded credentials in the URI if needed.

| Environment variable | Purpose/default |
| --- | --- |
| PORT | API port, 5000 |
| CLIENT_ORIGIN | Comma-separated exact HTTP(S) origins, defaults to http://localhost:5173 |
| MONGODB_URI | MongoDB connection URI |
| JWT_SECRET | Required randomly generated secret, at least 32 characters |
| JWT_EXPIRY_SECONDS | Session duration, 86400 (24 hours) |
| BCRYPT_COST | Password hash cost, 12 |
| HEALTH_CHECK_RETENTION_DAYS | Health check retention, 30 |
| MAX_MONITORS_PER_USER | Monitor limit, 20 (configurable from 1 to 20) |
| ALLOW_DEMO_SERVICE | Development-only exception for http://127.0.0.1:4000/health, false by default |
| MONITORING_ENABLED | Enable scheduled monitoring, true by default (manual checks remain available) |
| MONITOR_POLL_INTERVAL_MS | Scheduler polling frequency, 1000 (100–60000 ms) |
| MONITOR_MAX_CONCURRENCY | Shared scheduled/manual worker limit, 5 (1–50) |
| MONITOR_SHUTDOWN_TIMEOUT_MS | Deadline for stopping monitoring work, 15000 (1000–60000 ms) |
| NODE_ENV | development, test or production; production enables Secure cookies |
| VITE_API_BASE_URL | Client .env API base, http://localhost:5000/api |

Open http://localhost:5173 to register, log in, manage monitors at /monitors and view incidents at /incidents. The health endpoint is http://localhost:5000/api/health. The API requires MongoDB at startup and initializes indexes before accepting requests.

Monitor configuration accepts public HTTP(S) endpoints, with GET as the supported method. DNS validation occurs during creation, URL changes and before each outgoing check. The interval of 15–300 seconds is the delay after check completion before the next eligible check. Timeouts from 1000 to 10000 milliseconds include DNS resolution, connection, TLS and response headers. List pages contain at most 100 records. The maximum monitor count is checked before creation and can be exceeded by concurrent requests.

Pulse supports one running backend instance. Scheduled and manual checks share an in-process capacity limit and per-monitor execution coordination. Database writes use standalone MongoDB and are not multi-collection atomic.

Confirmed availability changes to UP or DEGRADED on successful checks unless a DOWN monitor still needs recovery confirmation. Consecutive target failures open an incident at the configured threshold. Consecutive healthy or slow successes resolve the outage. Pauses, relevant configuration edits and excessive gaps reset incomplete sequences. Incident downtime is based on observed timestamps and may include unobserved periods.

Dashboard and monitor details support 1h, 24h, 7d and 30d analytics. Uptime is successful eligible checks divided by eligible checks, with slow successes included and security-blocked observations excluded. Missing data is unavailable rather than 100% uptime or zero latency. Latency statistics use successful HTTP observations only; P95 is MongoDB's approximate percentile. All ranges are UTC and limited by configured health-check retention.

## Local demo service

The demo service is a development-only fixture bound to 127.0.0.1:4000. In a separate terminal:

```powershell
npm run demo
```

Open `http://127.0.0.1:4000/` for the standalone mode control panel. See the [demo guide](docs/demo-guide.md) for the complete demonstration sequence and spoken walkthrough.

Set `ALLOW_DEMO_SERVICE=true` in the root .env and restart Pulse, or set the environment variable before starting it. Create a monitor at `http://127.0.0.1:4000/health`. The exception is unavailable in production and applies only to that endpoint.

Switch modes from PowerShell:

```powershell
Invoke-RestMethod -Method Post http://127.0.0.1:4000/mode/healthy
Invoke-RestMethod -Method Post http://127.0.0.1:4000/mode/slow -ContentType application/json -Body '{"delayMs":1500}'
Invoke-RestMethod -Method Post http://127.0.0.1:4000/mode/down
```

Healthy mode returns HTTP 200 immediately, slow mode returns HTTP 200 after a bounded delay (100–15000 ms, default 1500), and down mode returns HTTP 503. Mode state lives in memory. Open a monitor's details page to run a manual check and see actual history.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the frontend and backend together |
| `npm run validate:env` | Validate backend configuration |
| `npm test` | Run Vitest and Supertest tests against a dedicated test database |
| `npm run build` | Build the production frontend |
| `npm run demo` | Start the loopback demo service (development only) |
| `docker compose down` | Stop MongoDB while preserving its data volume |

## Production build plan (not deployed)

Use one always-running Node instance behind HTTPS, serving both the built React client and `/api` from the same origin. Configure a private managed MongoDB instance and set `CLIENT_ORIGIN` to the exact public HTTPS origin, `NODE_ENV=production`, a unique random `JWT_SECRET`, `MONGODB_URI`, and `ALLOW_DEMO_SERVICE=false`. Do not deploy the local demo service. Express keeps proxy trust disabled by default; configure the reverse proxy and rate-limit behavior deliberately for the chosen host.

In the build environment, set `VITE_API_BASE_URL=/api` before `npm run build`. Then start the backend with `npm run start -w server`. The backend fails startup if the built `client/dist/index.html` is absent. The host must keep the process running continuously for the in-process scheduler; sleeping or serverless hosting cannot provide scheduled uptime checks. See [architecture](docs/architecture.md) and [security review](docs/security-review.md).

## Documentation

- [Architecture](docs/architecture.md)
- [API reference](docs/api-reference.md)
- [Database schema](docs/database-schema.md)
- [Testing](docs/testing.md)
- [Limitations](docs/limitations.md)
- [Code0 usage](docs/code0-usage.md)
- [Security review](docs/security-review.md)
- [Demo guide](docs/demo-guide.md)

## Real application screenshots

Captured from the local browser against a disposable demo database with actual HTTP observations: [dashboard](docs/screenshots/application/dashboard.jpg), [monitor details](docs/screenshots/application/monitor-details.jpg), [open incident](docs/screenshots/application/open-incident.jpg), [resolved incident](docs/screenshots/application/resolved-incident.jpg), [monitors](docs/screenshots/application/monitors.jpg), [mobile dashboard](docs/screenshots/application/mobile-dashboard.jpg), [demo controls](docs/screenshots/application/demo-control-panel.jpg), [landing](docs/screenshots/application/landing.jpg), and [login](docs/screenshots/application/login.jpg).
