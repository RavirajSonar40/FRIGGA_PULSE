# Limitations

Phase 2 provides authentication and database models. Monitor CRUD, health-check scheduling, incident detection, analytics and the demo service are pending future phases.

- Clearing the browser cookie on logout does not revoke a previously stolen JWT. Tokens expire after the configured duration; each authenticated request checks that the user still exists.
- SameSite=Lax cookies are intended for same-site deployments; production requires HTTPS and preferably same-origin deployment.
- Registration and login rate limits use process-local memory. Limits reset when the API restarts.
- Refresh tokens, OAuth, password reset, email verification and role-based access control are outside Phase 2.
- MongoDB TTL deletion is asynchronous, and future uptime analytics will use retained history only.
- The health check model retains only generic sanitized error messages. Future monitoring must map upstream errors to safe diagnostic categories and avoid storing sensitive response or request content.
- Future monitor CRUD must validate URL destinations against SSRF threats, enforce ownership and validate cross-field configuration constraints before writes.
