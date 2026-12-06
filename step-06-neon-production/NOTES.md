https://learn-mcp-step-06.abubakarbinzohaib.workers.dev/mcp

# Step 06 · Production sales tools

The Worker uses `HYPERDRIVE.connectionString` with node-postgres. Each tool opens a transaction and sets `app.tenant_id` from the verified company in the OAuth token. Current membership is checked in this step's own D1 database. The Postgres setting is transaction-local so a pooled connection can serve another company safely after the transaction ends. Business SQL also filters by the company explicitly.

## Orders and summaries

- `list_orders` sorts by date and order ID, with the same two fields used in the cursor. Filtering by product selects orders containing that product. The total still covers the whole order.
- `get_sales_summary` reuses the fixed Step 05 queries to group historical line revenue by month, product or customer.
- `create_order` records the header and lines in one transaction, takes the price from the catalog, and rolls back if any product is missing. An advisory lock serializes order ID allocation and request ID checks for the company. Retries use the same request ID. Reusing an ID with different order details returns an error.

## Isolation checks

The integration test uses three local PostgreSQL roles. The owner applies migrations and seeds demo data under the applicable company context. The connector runs the tools. A test-only bypass role installs fixtures and exercises application filters independently of RLS.

| Condition | What the test checks |
| --- | --- |
| Company A or B queries business rows | Only its own rows are visible. Internal staging tables are restricted to the owner. |
| A write policy is temporarily changed to `WITH CHECK (true)` | The cross-company insert starts succeeding and the test detects it. The policy change is rolled back. |
| A tool query runs outside `forTenant` | A known nonempty page comes back empty, so the fixture detects that the tenant was never set. |
| A list query temporarily omits the company filter | RLS still keeps the wrong company out. Under a test role that bypasses RLS, the same change reveals the sentinel order and the query check catches it. |

The test also checks the connector's `rolbypassrls` flag, forced policies on each sales and staging table, absence of `TRUNCATE` privileges, and access to functions and views. It checks cursor pagination, rollback after an invalid line, and concurrent retry of the same order.

## Provision and test

1. Create a Neon `step-06` branch from the live `step-05` branch and a `step-06-dev` child. Apply `npm run db:migrate` separately on both branches, using each branch's owner URL in `MIGRATION_DATABASE_URL`. Keep the URLs in separate ignored files. Do not apply these migrations to the Step 05 branch.
2. The migration creates `stockroom_step06_connector` with `NOBYPASSRLS` and no initial password. Set a fresh `STEP06_CONNECTOR_PASSWORD` and run `npm run db:connector-password` once for each branch, with that branch's owner URL. Keep the production and dev passwords separate.
3. The separate `learn-mcp-step-06-auth` database is bound as `AUTH_DB` in Wrangler. Its initial auth migration is applied. Put a fresh `BETTER_AUTH_SECRET` into the deployed Worker secrets before deploying.
4. Configure a new Hyperdrive connection to the direct production connector URL from `step-06` and disable query caching. Replace the placeholder Hyperdrive ID in Wrangler. For local runs set `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` to the connector URL from `step-06-dev`. Keep that connection string out of Wrangler config and Git.
5. Create a Step 06 account, check its company ID in Step 06 D1, then run `npm run db:seed -- <company-id>` with that environment's owner URL. Step 05 memberships are separate.
6. Run `npm run typecheck` and `npm test`. For SQL regression tests, create a fresh local PostgreSQL database named `step06_test_<suffix>` owned by a nonsuperuser with `CREATEROLE`. Point `TEST_OWNER_DATABASE_URL` and `TEST_ADMIN_DATABASE_URL` at that same disposable database using the owner and test admin roles. Run `npm run test:postgres`. To also test authenticated Worker tool calls, set `TEST_DATABASE_URL` to the same database using the test connector role, then rerun `npm test`.

## Connector prompts after deployment

- “List five November 2026 orders, then use the returned cursor for the next page.”
- “Summarize November 2026 revenue by product.”
- “Create an order dated 2026-11-30 for customer 1 with two units of product 1. Report the order ID, request ID, and total. Retry it with that same request ID and confirm that the order ID stays the same.”

Use the Step 06 Hyperdrive dashboard metrics to confirm the deployed calls used the new config.

## Reflection

What I learned: A transaction-local company setting makes PostgreSQL enforce the tenant boundary, and reusing a request ID lets me retry an order safely.

What was hard and how I got past it: Local signup failed until I applied the local D1 migration. I then used the account’s actual company ID to seed the dev branch and tested two pages, one order, and a retry.

What I will learn next: I’ll test how to route shared and dedicated tenant databases while keeping the same company checks in every tool.
