# Stockroom security

Stockroom protects company records, membership, report approvals and OAuth credentials. Inputs arrive through OAuth routes, MCP tools and resources, widget calls, queue messages, Workflow events and scheduled delivery. A caller may control arguments or stored business text. A valid account can also lose its privileges after starting a job.

| Priority | Risk | Control and evidence |
| --- | --- | --- |
| 1 | Wrong issuer, audience, scope or expired token | Better Auth verifies the token before resolving the tenant. Per-tool scope checks are applied as a second boundary. |
| 1 | Guessed ID, injected company name or shared cache | Use the token's tenant and the current membership. Reports and imports check their owner, database access uses RLS, and company skills are private. See the inherited tenancy and skills suites. |
| 1 | Stale authority during background work | Import writes and report publication recheck the actor. Tests cover importer removal and approver demotion. Scheduled event delivery acts as a delivery service, reading and releasing committed outbox entries only. |
| 1 | Replayed, changed or cross-company confirmation | Short-lived HMAC state binds the principal, operation and a digest of validated arguments. See the confirmation tests. |
| 2 | Stored text attempts to steer the model | Treat tool data and quoted policies as untrusted. React renders text as text, and sensitive write tools enforce authorization and confirmation at the server. |
| 2 | Abuse and sensitive diagnostics | Apply the existing per-user write limit. Structured audit records contain company, actor, method, status and time. Keep logs access-controlled and set a retention period before deployment. |

Use a distinct Wrangler secret for `CONFIRMATION_SECRET`. Rotating it invalidates outstanding confirmation codes. Change `BETTER_AUTH_SECRET` through Wrangler and reconnect clients as needed. Rotate direct Neon connector passwords on the Step 21 branches, then update the two corresponding Hyperdrive origins. If a CIMD sidecar is configured, rotate its signing key on both ends together. Keep all secret values out of the repository and command output.

