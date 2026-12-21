# Internal Phase 8 security review

This is a source review and local verification, not an independent penetration test or security certification.

## Scope and evidence

Reviewed authentication and session code; authorization, Zod validation and rate limits; URL validation and native HTTP checking; scheduler, worker, observation journal and incident state machine; analytics aggregation; production environment handling; Git tracked files and ignore rules. Verification used Vitest/Supertest, an isolated live MongoDB database with the loopback demo service, two authenticated accounts, and a backend restart during an open incident. The disposable database was dropped after verification.

## Findings and fixes

| Severity | Finding | Resolution |
| --- | --- | --- |
| Medium | Production startup accepted an HTTP `CLIENT_ORIGIN`, a placeholder JWT secret, or `ALLOW_DEMO_SERVICE=true`. The demo URL exception still required development mode, but this was an unsafe deployment configuration. | Production environment validation now rejects these values. Focused tests cover valid and invalid settings. |
| Medium | The backend did not serve the built SPA for same-origin deployment. A naive fallback also returned `index.html` for missing asset paths. | Production Express now serves `client/dist`, falls back only for extensionless non-API GET routes, and fails clearly if the build is missing. A production-mode smoke check returned 200 for `/dashboard`, 404 for a missing `.js` asset and the normal API health response. |
| Low | Frequent manual checks can overweight a monitor in check-based uptime because analytics count checks, not elapsed time. | Documented as a metric limitation. No product claim of continuous uptime. |
| Low | The monitor quota is checked before insertion and can be exceeded by concurrent creations. | Retained as a documented single-instance limitation; a safe strict quota requires additional coordination. |

No authentication or cross-user authorization bypass was found in the reviewed routes. Twelve foreign-resource request types returned 404 in live two-account verification; a mass-assignment attempt returned 400. A foreign incident filter returned an empty list, and the other user's dashboard showed only their own monitor. This is evidence for those paths, not proof against every possible attack.

## Reviewed boundaries

- **Sessions:** bcrypt password hashes are selected only for credential verification. Public user responses exclude hashes. JWT verification restricts HS256, issuer, audience and expiry. Cookies are HttpOnly, SameSite=Lax, scoped to `/api`, and Secure in production. Logout clears the cookie; it does not revoke a stolen stateless JWT. Authentication routes are rate limited and duplicate email races are caught by the unique index.
- **Input and ownership:** Authenticated resource routes validate IDs, bodies and bounded query parameters. Monitor service queries use the authenticated user ID; child resources are reached through owned monitors or an owned monitor ID set. The API ignores client-supplied ownership because strict Zod schemas reject unknown fields. Search regex metacharacters are escaped.
- **SSRF:** Configuration and every execution validate HTTP(S) URLs, credentials, hostnames and all DNS answers. The checker connects to a validated numeric IP while preserving HTTP Host and TLS identity; it does not follow redirects or use proxy environment settings. It destroys response streams without buffering bodies. The overall deadline covers DNS through response headers. The exact loopback demo URL is accepted only in development when enabled.
- **API resource controls:** Helmet and a fixed credentialed CORS allowlist are active. State-changing browser requests from untrusted origins are rejected. JSON bodies are limited to 32 KB. Manual checks have a per-user rate limit, use the same global worker capacity as scheduled checks, and cannot overlap on one monitor. Logs contain method/status/timing, not paths, bodies, cookies or tokens.
- **Persistence:** A stable check ID and monitor journal make staged observation replay idempotent across partial writes. The incident collection has a partial unique index for open incidents. Analytics exclude unpublished samples. The live restart test preserved an open incident and its prior observations, resumed scheduling without inventing missed checks, then confirmed recovery through the normal threshold. Multi-collection updates are not atomic; a crash before staging can lose an observation.

## Production defense in depth

Deploy one continuously running Node process behind HTTPS with managed MongoDB on a private network. Restrict outbound traffic to intended public destinations at the network layer; application SSRF checks are not a substitute for egress controls. Keep the API and built client on the same origin. Set `VITE_API_BASE_URL=/api` during the client build and `CLIENT_ORIGIN` to the exact public HTTPS origin. Keep `ALLOW_DEMO_SERVICE=false`, use a unique random JWT secret, and do not deploy the demo service. Keep reverse proxy forwarding explicit; Express does not trust proxy headers by default. Monitor the process and MongoDB connection. A sleeping or serverless host cannot provide continuous scheduled monitoring.
