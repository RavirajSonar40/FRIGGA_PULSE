# Limitations

Pulse provides confirmed availability, incidents and on-demand check-based analytics. Notifications and production deployment remain future work.

- Clearing the browser cookie on logout does not revoke a previously stolen JWT. Tokens expire after the configured duration; each authenticated request checks that the user still exists.
- SameSite=Lax cookies are intended for same-site deployments; production requires HTTPS and preferably same-origin deployment.
- Registration and login rate limits use process-local memory. Limits reset when the API restarts.
- Refresh tokens, OAuth, password reset, email verification and role-based access control are outside Phase 2.
- MongoDB TTL deletion is asynchronous, and future uptime analytics will use retained history only.
- The health check model retains only generic sanitized error messages. Future monitoring must map upstream errors to safe diagnostic categories and avoid storing sensitive response or request content.
- Configuration- and execution-time URL validation, IP pinning and blocked redirects reduce SSRF exposure. Production deployments still require outbound network restrictions and network isolation. OS DNS lookup may continue outside the engine after cancellation, but its late results are ignored and worker capacity is released.
- Monitor count is checked before creation; concurrent requests can exceed the configured limit. A strict concurrent quota would require additional coordination.
- The standalone MongoDB deployment uses retryable child-first deletion and may temporarily have partially removed history after a failure. In-process coordination prevents new jobs during mutations and waits for persistence. There is no cross-process locking or distributed scheduler guarantee.
- Monitoring persistence spans multiple documents. The durable monitor journal records observation identity and transition before child writes, allowing bounded retry after partial writes. A process crash before staging can lose an observation; independent writes may be visible before reconciliation. There is no exactly-once or atomic multi-collection guarantee.
- Scheduling is completion-based rather than fixed-rate; polling intervals, capacity and timeouts affect when the next check executes.
- The demo service uses loopback and in-memory state and is excluded from production deployment.
- Check-based uptime estimates the proportion of eligible observations. It cannot infer continuous availability or fill monitoring gaps, and monitors with different check frequencies contribute different sample weights.
- Frequent manual checks also contribute samples and can bias check-based uptime toward the periods when they were run.
- P95 is an approximate t-digest percentile. Legacy successes with missing isSlow are classified as unknown rather than retroactively applying current thresholds.
- Analytics scan retained indexed history on demand; long ranges and larger monitoring volume can increase query cost. The common UTC range is clipped by health-check retention. MongoDB reads are not atomic across monitor, check and incident collections.
- Excessive gaps (more than twice the interval plus timeout) reset incomplete sequences at the next observation. Confirmed open incidents remain open. Observed incident duration can include unobserved time and cannot establish continuous availability during downtime or pauses.
- URL changes are blocked while any retained health-check or incident history exists. After TTL expiry, only remaining history can establish that constraint.
