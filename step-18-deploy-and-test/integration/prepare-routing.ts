import assert from "node:assert/strict";
import { withOwner } from "../scripts/database.ts";
import { migrate } from "../scripts/migrate.ts";
import { seedDemo } from "../scripts/seed.ts";
import { routeShared, routeEnterprise, sharedCustomer, enterpriseCustomer } from "../test/setup/routing-fixtures.ts";

function localOwner(value: string | undefined) {
  assert.ok(value, "Set both local migration-owner URLs.");
  const url = new URL(value);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(url.hostname));
  assert.match(url.pathname, /^\/step16_test_[a-z0-9_]+$/);
  return url;
}

const shared = localOwner(process.env.MIGRATION_DATABASE_URL_SHARED);
const enterprise = localOwner(process.env.MIGRATION_DATABASE_URL_ENTERPRISE);
assert.notEqual(shared.host, enterprise.host, "Use separate disposable PostgreSQL instances.");
await migrate(shared.href);
await migrate(enterprise.href);
assert.deepEqual(await migrate(shared.href), []);
assert.deepEqual(await migrate(enterprise.href), []);
await seedDemo(shared.href, "step06-company-a");

// Each instance holds both IDs. A wrong route still returns a row, but with a different value.
for (const [instance, ownOrg, name] of [
  [shared, routeShared, sharedCustomer],
  [enterprise, routeEnterprise, enterpriseCustomer]
] as const) {
  await withOwner(instance.href, async client => {
    for (const orgId of [routeShared, routeEnterprise]) {
      const customerName = orgId === ownOrg ? name : "Wrong Database";
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
      await client.query("INSERT INTO sales.customers VALUES ($1, 1, $2, 'routing@example.com', 'Test City')", [orgId, customerName]);
      await client.query("INSERT INTO sales.categories VALUES ($1, 1, 'Fixture Category')", [orgId]);
      await client.query("INSERT INTO sales.products VALUES ($1, 1, 1, 'Fixture Product', 7.00)", [orgId]);
      await client.query("INSERT INTO sales.orders (org_id, order_id, customer_id, sold_on) VALUES ($1, 1, 1, '2026-11-03')", [orgId]);
      await client.query("INSERT INTO sales.order_items VALUES ($1, 1, 1, 1, 1, 7.00)", [orgId]);
      const privateId = orgId === routeShared ? 701 : 702;
      await client.query("INSERT INTO sales.customers VALUES ($1, $2, $3, 'private@example.com', 'Test City')", [orgId, privateId, customerName]);
      await client.query("INSERT INTO sales.orders (org_id, order_id, customer_id, sold_on) VALUES ($1, $2, $2, '2026-11-04')", [orgId, privateId]);
      await client.query("INSERT INTO sales.order_items VALUES ($1, $2, 1, 1, 1, 7.00)", [orgId, privateId]);
    }
  });
}

console.log("Prepared two local databases with both company IDs and distinct route markers.");
