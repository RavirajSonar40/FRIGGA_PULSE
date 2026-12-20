# Testing

Run `npm test` from the repository root after configuring the root environment and starting MongoDB. Vitest runs the original Phase 1 health tests, monitor model validation tests, and Supertest authentication/database integration tests.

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
