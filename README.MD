# Pulse

Pulse is an API monitoring and uptime tracking platform. It will track HTTP endpoint availability, response time, outages and recovery. Phase 3 adds authenticated monitor management to the React and Express modular monolith.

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
| NODE_ENV | development, test or production; production enables Secure cookies |
| VITE_API_BASE_URL | Client .env API base, http://localhost:5000/api |

Open http://localhost:5173 to register, log in and manage monitors at /monitors. The health endpoint is http://localhost:5000/api/health. The API requires MongoDB at startup and initializes indexes before accepting requests.

Monitor configuration accepts public HTTP(S) endpoints, with GET as the supported method. DNS validation occurs during creation and URL changes. Monitoring intervals range from 15 to 300 seconds, timeouts from 1000 to 10000 milliseconds, and list pages contain at most 100 records. The maximum monitor count is checked before creation and can be exceeded by concurrent requests.

The demo exception is disabled by default and is available only in development for the exact configured endpoint above. Scheduled checks and network connection security are planned for Phase 4.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the frontend and backend together |
| `npm run validate:env` | Validate backend configuration |
| `npm test` | Run Vitest and Supertest tests against a dedicated test database |
| `npm run build` | Build the production frontend |
| `docker compose down` | Stop MongoDB while preserving its data volume |

## Documentation

- [Architecture](docs/architecture.md)
- [API reference](docs/api-reference.md)
- [Database schema](docs/database-schema.md)
- [Testing](docs/testing.md)
- [Limitations](docs/limitations.md)
- [Code0 usage](docs/code0-usage.md)
