# Limitations

Phase 3 provides authentication, database models and monitor management. Health-check scheduling, incident detection, analytics and the demo service are pending future phases.

- Clearing the browser cookie on logout does not revoke a previously stolen JWT. Tokens expire after the configured duration; each authenticated request checks that the user still exists.
- SameSite=Lax cookies are intended for same-site deployments; production requires HTTPS and preferably same-origin deployment.
- Registration and login rate limits use process-local memory. Limits reset when the API restarts.
- Refresh tokens, OAuth, password reset, email verification and role-based access control are outside Phase 2.
- MongoDB TTL deletion is asynchronous, and future uptime analytics will use retained history only.
- The health check model retains only generic sanitized error messages. Future monitoring must map upstream errors to safe diagnostic categories and avoid storing sensitive response or request content.
- Configuration-time URL and DNS validation reduces SSRF exposure but cannot prevent DNS rebinding. Phase 4 must validate and pin the actual destination, repeat security checks for each outbound request, and validate redirect destinations.
- Monitor count is checked before creation; concurrent requests can exceed the configured limit. A strict concurrent quota would require additional coordination.
- The standalone MongoDB deployment uses retryable child-first deletion and may temporarily have partially removed history after a failure. Phase 4 must coordinate in-flight jobs with monitor deletion and pause/resume.
- Phase 5 must define counter and incident behavior across pause/resume monitoring gaps.
- URL changes are blocked while any retained health-check or incident history exists. After TTL expiry, only remaining history can establish that constraint.
