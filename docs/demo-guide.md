# Pulse local demonstration

## Prepare

Install Node.js 22.12+, npm and Docker. From the repository root run `npm ci`, copy `.env.example` to `.env` and `client/.env.example` to `client/.env`, set a random `JWT_SECRET`, and run `docker compose up -d`. See the README for environment details. Keep the demo service on the same machine as Pulse.

In terminal one run `npm run demo`. Open `http://127.0.0.1:4000/` to see the development-only control panel. It changes the real response from `http://127.0.0.1:4000/health`.

In terminal two set `ALLOW_DEMO_SERVICE=true` in the root `.env`, then run `npm run dev`. Open `http://localhost:5173/`. The exception is development-only and limited to the exact loopback health URL. It is unavailable in production.

Register a disposable local demo account. Add a monitor named **Payment API** with URL `http://127.0.0.1:4000/health`, interval **15 seconds**, timeout **5000 ms**, latency threshold **500 ms**, failure threshold **2**, and recovery threshold **2**. The reduced failure threshold makes the demonstration quicker; the default is still 3.

## Show the workflow

1. Set the demo panel to **Healthy**. The service returns HTTP 200. Wait for a scheduled check and show confirmed **UP**, the check history and response time.
2. Set **Slow** with a 1200 ms delay. The service still returns HTTP 200. Wait for a check or use **Run check**. Show **DEGRADED** and the slow successful observation in the history and chart.
3. Set **Down**. The service returns HTTP 503. After the first failed check, show failure progress `1 / 2` and no incident. After the next failure, show **DOWN** and one **OPEN** incident. Extra failures belong to that incident.
4. Set **Healthy** again. The first success starts recovery confirmation while the outage remains confirmed. The second success resolves the incident. Open its timeline for first failure, confirmation, first recovery success, final confirmation, observed downtime and delays.
5. Switch the monitor analytics between 1h and 24h. Explain that uptime is the fraction of eligible checks that succeeded, slow checks count as successful, and P95 is approximate. Empty buckets mean no observation.
6. Pause the monitor and confirm that no new scheduled checks appear. Resume it and wait for the next check. Edit the monitor name, search for it, then delete it using the confirmation control. Log out.

The scheduler selects due monitors and submits secure HTTP checks to a bounded worker pool. Consecutive failures confirm an outage; consecutive successes confirm recovery. Monitor state, observations and incidents persist in MongoDB. Analytics aggregate retained observations. Observed downtime can include unobserved periods; Pulse does not measure exact continuous uptime or identify the root cause.

## Spoken walkthrough (3–5 minutes)

“Pulse monitors HTTP APIs on a schedule. I’ve connected this Payment API monitor to a local service that returns real HTTP responses. In healthy mode a scheduled check returns 200, and Pulse records an UP state and its latency. I’ll add a delay to show a slow but successful response: it appears as DEGRADED without counting as a failed check. Now I’ll switch the service to HTTP 503. The first failure is visible, but the configured threshold prevents a premature incident. On the second failure, Pulse confirms DOWN and opens one incident. Further failures do not duplicate it. I’ll restore HTTP 200. Two successes confirm recovery and resolve the incident. The timeline shows the actual observation and confirmation times. The chart and uptime metric use persisted checks from MongoDB; P95 is approximate and missing data stays missing. The scheduler uses bounded concurrency, and every check validates its destination to reduce SSRF risk. This is a single-instance application with check-based availability, not a continuous or distributed uptime measurement.”

## Troubleshooting and cleanup

- If creation rejects the local URL, ensure `NODE_ENV=development` and `ALLOW_DEMO_SERVICE=true` were set **before** starting the backend. The exception applies only to the exact demo URL.
- If no checks appear, ensure MongoDB and both services are running, the monitor is active, and at least one 15-second interval has elapsed after the prior check completes.
- If slow responses fail, keep the delay below the monitor timeout. If the state stays DOWN after one success, wait for the second recovery check.
- Stop the frontend/backend and demo terminals with Ctrl+C. Delete the disposable monitor through the UI if desired. `docker compose down` stops MongoDB without deleting its data volume.
