# API reference

All endpoints are prefixed with `/api`. Unknown routes return HTTP 404. Errors contain an `error` string and validation errors may also contain a `fields` object keyed by field name.

## GET /api/health

Returns HTTP 200 with `status: ok`, `application: up`, and `database: connected` when Mongoose is connected. Returns HTTP 503 with `status: degraded`, `application: up`, and `database: disconnected` otherwise.

## POST /api/auth/register

JSON request: `{ name, email, password }`. Name is trimmed (2–80 characters), email normalized, password at least 8 characters and at most 72 UTF-8 bytes.

- 201: `{ user: { id, name, email, createdAt, updatedAt } }` and a session cookie.
- 400: Invalid input.
- 409: Email already registered.
- 415: Unsupported content type.
- 429: Too many credential attempts.

## POST /api/auth/login

JSON request: `{ email, password }`.

- 200: Same sanitized user shape and session cookie.
- 400: Invalid input.
- 401: Generic invalid email or password response.
- 415: Unsupported content type.
- 429: Too many credential attempts.

## GET /api/auth/me

- 200: Same sanitized user shape if the cookie contains a valid JWT and the user exists.
- 401: Missing, invalid, expired or unsupported credentials.

## POST /api/auth/logout

JSON request may be empty. Returns HTTP 200 with `{ message: "Logged out" }` and clears the session cookie, including expired sessions.

Browser clients must include credentials and use a configured allowed frontend origin. State-changing requests with untrusted origins return 403. Authentication responses specify `Cache-Control: no-store`. JWTs are returned only through an HTTP-only cookie named `pulse_session`.
