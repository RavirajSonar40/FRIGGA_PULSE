# Architecture

Pulse uses a modular monolith with a React client, Express API and MongoDB. Application creation, configuration, database startup and feature modules remain separate. Phase 3 adds the monitor management module. Scheduling, incident detection and analytics are reserved for future phases.

## Authentication flow

1. React sends credentials as JSON using Axios with credentials enabled.
2. Express checks the origin and rate limits registration/login. Zod validates input and bcrypt hashes new passwords or verifies existing hashes.
3. The API issues an HS256 JWT with subject, issuer, audience and expiry. The cookie is HTTP-only, SameSite=Lax, scoped to /api and Secure in production. The JSON response contains sanitized user information.
4. On startup, AuthProvider calls /api/auth/me. Server middleware verifies the JWT and loads the user from MongoDB. ProtectedRoute waits for session restoration before redirecting.
5. Logout clears the cookie and React user state.

JWTs never enter browser storage or response JSON. CORS allows only configured frontend origins and includes credentials. Browser state-changing requests from untrusted origins are rejected. Auth routes do not cache responses. Logs exclude request URLs, bodies, cookies and tokens.

Use same-origin deployment with HTTPS in production. All future user-owned resources must be scoped on the server to the authenticated user's ID. Monitor queries must filter by userId, and health checks and incidents must be accessed through monitors owned by that user.

## Monitor management

Express authenticates every monitor endpoint and validates request bodies, IDs and query parameters with Zod. Controllers delegate to the monitor service, which uses only the authenticated user ID in resource queries. Configuration changes use Mongoose optimistic concurrency; pause and resume update only the transitioning state and increment the document version. React uses protected /monitors and /monitors/:id routes and the shared credentialed Axios client.

URL validation parses HTTP(S) endpoints, rejects credentials, fragments and local hostnames, checks all resolved addresses using ipaddr.js, and rejects non-public IP ranges including mapped private addresses and cloud metadata or platform endpoints such as 169.254.169.254 and Azure's 168.63.129.16. DNS resolution has a three-second application deadline. This phase sends no HTTP monitoring requests. The only optional private destination is http://127.0.0.1:4000/health when ALLOW_DEMO_SERVICE=true and NODE_ENV=development.

The MongoDB deployment is standalone. Deletion removes related health checks and incidents first using idempotent queries, then deletes the owned parent. If a child deletion fails, the parent remains available for a retry; partial cleanup is possible. Phase 4 must coordinate deletion and pause/resume with in-flight monitoring jobs to avoid orphan records. Phase 5 must define counter and incident behavior across monitoring gaps.

Configuration-time DNS validation cannot prevent DNS rebinding during later requests. Phase 4 must resolve and validate the actual destination, pin the validated address for the connection, enforce safe redirect handling and repeat checks for every outbound monitoring request.
