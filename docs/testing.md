# Testing

Run `npm test` from the repository root after configuring the root environment and starting MongoDB. Vitest runs the original health, authentication, database and monitor model tests, plus monitor API and URL security tests. DNS resolution is mocked in automated monitor tests.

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

## Phase 3 verification

- Vitest: 5 test files, 143 tests passed, including all 46 existing tests.
- Monitor API tests cover defaults, validation, search/pagination and filters, ownership in both directions, partial configuration validation, URL history restrictions, idempotent pause/resume, cleanup and retry after partial failure, quota enforcement and origin protection.
- URL security tests cover public protocols and literal addresses, prohibited hostnames and IP ranges (including mapped IPv6), mixed DNS responses, empty answers, DNS errors and development-only demo allowlisting. DNS resolution is mocked.
- Production build: succeeded.
- Environment validation and MongoDB connectivity: passed.
- Browser smoke test using an isolated database: creation with real DNS validation, listing, search and pause-state filtering, editing, pause, resume, confirmed deletion and logout all passed. The disposable database was removed after verification.
- npm audit: 0 vulnerabilities.
