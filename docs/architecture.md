# Architecture

Pulse uses a modular monolith with a React client, Express API and MongoDB. Application creation, configuration, database startup and feature modules remain separate. Phase 2 implements four Mongoose models and the authentication module. Monitor management, scheduling, incident detection and analytics are reserved for future phases.

## Authentication flow

1. React sends credentials as JSON using Axios with credentials enabled.
2. Express checks the origin and rate limits registration/login. Zod validates input and bcrypt hashes new passwords or verifies existing hashes.
3. The API issues an HS256 JWT with subject, issuer, audience and expiry. The cookie is HTTP-only, SameSite=Lax, scoped to /api and Secure in production. The JSON response contains sanitized user information.
4. On startup, AuthProvider calls /api/auth/me. Server middleware verifies the JWT and loads the user from MongoDB. ProtectedRoute waits for session restoration before redirecting.
5. Logout clears the cookie and React user state.

JWTs never enter browser storage or response JSON. CORS allows only configured frontend origins and includes credentials. Browser state-changing requests from untrusted origins are rejected. Auth routes do not cache responses. Logs exclude request URLs, bodies, cookies and tokens.

Use same-origin deployment with HTTPS in production. All future user-owned resources must be scoped on the server to the authenticated user's ID. Monitor queries must filter by userId, and health checks and incidents must be accessed through monitors owned by that user.
