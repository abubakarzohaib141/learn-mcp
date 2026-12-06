# Stockroom tenancy decision

Status: company picker, token binding, shared/dedicated routing, company tools, browser invitation acceptance, tenant helpers, and the cross-tenant suite are implemented locally. Hosted verification is pending.

## Isolation model

| Model | Isolation and noisy neighbours | Cost and migrations | Backups and compliance |
| --- | --- | --- | --- |
| Shared tables with row-level security | Forced RLS filters rows by company inside each transaction. Companies share compute and can compete for capacity. | One schema and migration target. Adding a company has little fixed overhead. | A company-specific recovery or export must select and verify that company's rows. All companies share the database's region and backup schedule. |
| Schema per company | Schema privileges can separate tables. A shared connection needs careful schema selection. Companies still share compute. | Every company adds a copy of the tables and another migration target. | Schema exports are easier to separate than shared rows, while infrastructure and regional controls are still shared. |
| Database or project per company | Separate connection, credentials, and data boundary. A dedicated project can also give the company separate compute. | More connections and operational work. Apply the same migrations and verify drift on every destination. | Company-specific backup, restore, or regional policies can be configured at the chosen isolation boundary. Verify the contract requirements against the actual configuration. |

**Decision.** Most Stockroom companies use shared Neon tables with forced RLS. The enterprise fixture has a dedicated Neon database and Hyperdrive config. Both use the same schema, RLS policies, and migration history. Query caching stays disabled for both. Company identity and membership stay in the Step 07 D1 auth database. [Book lesson 19.7](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/) · [Neon multitenancy guide](https://neon.com/docs/guides/multitenancy)

## Step 06 changes needed

1. **Allow more than one membership per user.** Step 06's token issuer expects exactly one membership, and its organization hooks reject membership in a second company. Step 07 needs a signed-in company picker during OAuth authorization. The picker lists the caller's memberships and validates the selection before authorization continues. The grant carries that selection through token issuance and refresh, and a new connection is required to work in another company. Verify the provider's post-login and consent-reference hooks with the pinned version before wiring the picker. [Book lesson 18.10](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/)
2. **Resolve one request context.** Use the verified token's subject and company claim to load current membership, role, and routing tier from D1. Pass `{ orgId, userId, role, tier }` through the request. Resolve the role each time so removal and demotion take effect immediately. Model-facing tools accept business IDs, email addresses where needed, and tool arguments scoped to that context.
3. **Route through the data layer.** A tenant registry records the company, its tier, and a server-defined binding name. The router selects an allowlisted Hyperdrive binding. Missing or inconsistent routing data fails closed. Sales and settings tools use the same transaction helper and keep the explicit company filter. Run one numbered migration sequence across the shared and dedicated destinations. Migration-owner URLs stay in ignored files.
4. **Add company tools.** Add `list_my_companies`, `get_company_settings`, and admin-only `update_company_settings`, `invite_member`, and `remove_member`. Settings live in Neon under RLS and use a 60-second KV entry under `org:<orgId>:settings`. Updates delete that entry after committing. Settings preferences leave existing USD sales amounts and reports intact. Membership and authorization always use D1. Invitation creation and member removal use Better Auth's organization tables, with the current admin check included in each write. Browser acceptance calls the Better Auth organization plugin. [Better Auth organization plugin](https://better-auth.com/docs/plugins/organization)
5. **Accept invitations in the browser.** The server sends no invitation email. The inviter can pass along the acceptance link. Acceptance requires a signed-in account with a verified email matching the invite and a pending, unexpired invitation. The invitation grants only its recorded role in its recorded company. Local verification uses verified test accounts. Hosted account verification must be wired before demonstrating live acceptance. Per-company OIDC SSO is optional.

## Where company context applies

| Surface | Planned rule |
| --- | --- |
| Sales and company settings | The router and transaction helper take the request context. Queries, database policies, and relationships use the company ID. |
| Membership and invitations | D1 checks the active company's role. A browser invitation binds the recipient and organization. The company list exposes only the signed-in user's memberships. |
| Resources and prompts | Step 06 currently exposes neither. Verify requests for old note URIs or unregistered prompts return no tenant data. Any future handler uses the same context. |
| KV and Durable Object names | Build names from the verified company using `tenantKey` and `tenantObjectName`. KV stores settings, while the object-name helper prepares later steps. |
| Queues, Workflows, tasks, and events | Define `TenantEnvelope` with `orgId`, `userId`, and `requestId`. Later handlers must recheck current authority before acting. |
| Logs | Use request and company identifiers only where needed to trace routing. Keep tokens, invite tokens, secrets, and business rows out of logs. |

## Isolation test coverage

Local result: **33 Worker tests passed** with both database routes enabled, and the separate **PostgreSQL isolation matrix passed**. The PostgreSQL check confirmed that removing the application filter leaves RLS in force, cross-company writes are denied, and the transaction-local tenant setting clears after rollback. The Worker checks covered all 11 tool input schemas, stale OAuth grants after demotion or removal, guessed order IDs and KV keys, and rejection of legacy resource and prompt methods.

- Use two actual disposable databases for the shared and dedicated fixtures. Seed overlapping order IDs with different values and verify each token reaches its own database.
- Keep Step 06's RLS regression checks. Verify that removing an application filter still leaves company isolation, and that pooled requests start without a previous tenant's setting.
- Send company and user IDs to every tool and check that validation rejects them. Reject a company selection with no matching membership, and test guessed order IDs, cursors, foreign customer IDs, and legacy resource and prompt requests.
- Verify company-scoped KV keys and cache invalidation. Exercise removed and demoted members with tokens minted before their access changed.
- Reconnect with the same user to each of two authorized companies. Confirm the original grant stays bound to its original company even when the browser later picks another one.

## Local OAuth results

The picker test uses one signed-in browser session and two separate authorization requests for a user in two companies. It selects both companies, completes consent in reverse order, and verifies that each access token names its original company. Refresh keeps the original company after the browser selections are removed. A forged company header cannot keep a revoked token working. After membership is removed from one company, that company's next request and refresh fail, while the other company's token still works.

The local test also rejects an unrelated company, a cross-origin selection, a tampered OAuth continuation, and a second selection for a flow that has already been bound. To rerun the OAuth-only check, use `npm test -- test/tenancy/company-picker.test.ts` from this step's folder.

## Local database routing results

The D1 registry registers new organizations on the shared tier. An enterprise route can use the one dedicated binding configured in this step. The unique index prevents assigning that binding to two companies. Changing a route is an operator action after the destination database is ready. A missing registry row or binding cannot send an enterprise query to the shared database.

The same six business migrations run on both disposable PostgreSQL instances. Both databases hold the same two company IDs and order ID 1, with a different customer name on the wrong route. The shared-company token receives **Shared Route Customer** and the enterprise-company token receives **Dedicated Route Customer** through the local Worker, even with the other company ID supplied in a request header. Each fixture also has an order and a customer ID specific to that company. Hosted Hyperdrive routing and caching still need verification after provisioning.

### Repeat the routing check

1. Create a disposable database named `step07_test_<suffix>` on each of two separate local PostgreSQL instances. Use a database owner with `CREATEROLE` on each instance so the copied security migration can create the restricted connector role. The dedicated Neon deployment should also use its own project so both databases can apply the same role migration independently.
2. Set `MIGRATION_DATABASE_URL_SHARED` and `MIGRATION_DATABASE_URL_ENTERPRISE` to the owner URLs. Run `node integration/prepare-routing.ts` once on fresh databases. It uses the same migration runner as `npm run db:migrate:all` and loads the routing markers.
3. Set `TEST_DATABASE_URL` and `TEST_ENTERPRISE_DATABASE_URL` to those databases as `stockroom_step06_connector`. Run `npm test`. For ordinary tests without the routing fixture, run `npm test` with those environment variables unset.
4. For the direct PostgreSQL checks, use a third fresh disposable database. Set `TEST_OWNER_DATABASE_URL` to a migration role with `CREATEROLE` and `TEST_ADMIN_DATABASE_URL` to a local database superuser on that same database. Run `npm run test:postgres`. The test uses the superuser to load fixtures and confirm the isolation checks detect a faulty policy. The Worker uses the restricted connector role.

## Company administration

Run `npm run db:migrate:all` to apply `006_company_settings.sql` on both database routes. Configure a Step 07 KV namespace for `COMPANY_SETTINGS` before deploying. Local Worker tests use an emulated namespace.

Invitations last 48 hours and grant the member role. Retrying a pending invite returns the existing link. Admins can remove other members by email in their connected company. The OAuth administration test checks repeat invites, wrong or unverified email rejection, one-time acceptance, all three member mutation denials, and immediate revocation of the removed member's token. With disposable PostgreSQL enabled, it also checks default settings, an admin update, cache invalidation, member reads, and another company's independent settings.
