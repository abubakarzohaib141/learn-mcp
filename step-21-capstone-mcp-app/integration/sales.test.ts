import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import pg from "pg";
import { forTenant } from "../src/database.ts";
import { createOrder, createOrderInput, listOrders, summarizeSales } from "../src/orders.ts";
import { answerQuestion, compareDesigns, describeSchema, question } from "../src/sales.ts";
import { migrate } from "../scripts/migrate.ts";
import { seedDemo } from "../scripts/seed.ts";
import { createPurchaseOrder, inventoryKpis, listInventory, listSuppliers } from "../src/inventory.ts";

const companyA = "step21-company-a";
const companyB = "step21-company-b";
const connector = "stockroom_step21_connector";
const readable = [
  "sales.customers", "sales.categories", "sales.products", "sales.orders",
  "sales.order_items", "sales.company_settings", "staging.flat_sales"
];
const internal = ["staging.sales_1nf", "staging.orders_2nf", "staging.order_items_2nf", "staging.demo_seeded"];

function testUrl(value: string | undefined) {
  assert.ok(value, "Set the disposable Step 21 database URLs.");
  const url = new URL(value);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.match(url.pathname, /^\/step21_test_[a-z0-9_]+$/);
  return url;
}

async function open(url: URL) {
  const client = new pg.Client({ connectionString: url.href });
  client.on("error", () => console.error("Local PostgreSQL test connection lost."));
  await client.connect();
  return client;
}

async function rejectedCrossCompanyInsert(client: pg.Client) {
  await assert.rejects(client.query(`
    INSERT INTO sales.orders (org_id, order_id, customer_id, sold_on)
    VALUES ($1, 9999, 999, '2027-01-01')
  `, [companyB]), { code: "42501" });
}

function withoutCompanyFilter(client: pg.Client): pg.Client {
  return new Proxy(client, {
    get(target, key, receiver) {
      if (key !== "query") return Reflect.get(target, key, receiver);
      return (sql: string, values: unknown[]) => {
        assert.ok(sql.includes("WHERE o.org_id = $1"));
        return target.query(sql.replace("WHERE o.org_id = $1", "WHERE $1::text IS NOT NULL"), values);
      };
    }
  });
}

test("Step 21 PostgreSQL tenant matrix and RLS regression checks", async () => {
  const ownerUrl = testUrl(process.env.TEST_OWNER_DATABASE_URL);
  const adminUrl = testUrl(process.env.TEST_ADMIN_DATABASE_URL);
  assert.equal(ownerUrl.host + ownerUrl.pathname, adminUrl.host + adminUrl.pathname);
  const connectorUrl = new URL(ownerUrl.href);
  connectorUrl.username = connector;
  connectorUrl.password = "test-only";

  const owner = await open(ownerUrl);
  const admin = await open(adminUrl);
  try {
    assert.equal((await migrate(ownerUrl.href)).length, 17);
    assert.deepEqual(await migrate(ownerUrl.href), []);
    assert.equal(await seedDemo(ownerUrl.href, companyA), true);
    assert.equal(await seedDemo(ownerUrl.href, companyA), false);

    // Separate fixtures use overlapping keys plus sentinel records unique to company B.
    await admin.query(`
      INSERT INTO sales.company_settings VALUES ('step21-company-a', 'USD', 1, 0),
        ('step21-company-b', 'EUR', 4, 100);
      INSERT INTO sales.categories VALUES ('step21-company-b', 1, 'Private category');
      INSERT INTO sales.products VALUES ('step21-company-b', 1, 1, 'Private product', 10),
        ('step21-company-b', 999, 1, 'Private product only', 10);
      INSERT INTO sales.customers VALUES ('step21-company-b', 1, 'Private customer', 'private@example.com', 'Private city'),
        ('step21-company-b', 999, 'Private customer only', 'only@example.com', 'Private city');
      INSERT INTO sales.orders (org_id, order_id, customer_id, sold_on) VALUES ('step21-company-b', 1, 1, '2027-01-05');
      INSERT INTO sales.order_items VALUES ('step21-company-b', 1, 1, 1, 1, 999);
      INSERT INTO staging.flat_sales VALUES ('step21-company-b', 1, 1, '2027-01-05', 1,
        'Private customer', 'private@example.com', 'Private city', '[{"quantity":1,"unit_price":999}]');
    `);

    const { rows: [role] } = await owner.query(`
      SELECT rolbypassrls, rolsuper, rolcreaterole FROM pg_roles WHERE rolname = $1
    `, [connector]);
    assert.deepEqual(role, { rolbypassrls: false, rolsuper: false, rolcreaterole: false });
    const { rows: protectedTables } = await owner.query(`
      SELECT n.nspname || '.' || c.relname AS name, c.relrowsecurity, c.relforcerowsecurity,
             has_table_privilege($1, c.oid, 'TRUNCATE') AS connector_truncate,
             has_table_privilege(current_user, c.oid, 'TRUNCATE') AS owner_truncate
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname IN ('sales','staging','inventory','billing') AND c.relkind='r'
    `, [connector]);
    assert.deepEqual(protectedTables.map(row => row.name).sort(),
      [...readable, ...internal, "sales.policy_documents", "sales.policy_passages", "sales.company_playbooks", "sales.imports", "sales.import_rows", "sales.reports", "sales.event_outbox", "inventory.products", "inventory.suppliers", "inventory.stock_movements", "inventory.purchase_orders", "inventory.purchase_order_items", "billing.company_plans", "billing.usage_counters", "billing.checkout_sessions", "billing.processed_webhook_events"].sort());
    for (const row of protectedTables) {
      assert.equal(row.relrowsecurity && row.relforcerowsecurity, true, row.name);
      assert.equal(row.connector_truncate || row.owner_truncate, false, row.name);
    }

    const ownerWithoutTenant = await owner.query("SELECT order_id FROM sales.orders");
    assert.deepEqual(ownerWithoutTenant.rows, []);
    const plain = await open(connectorUrl);
    try {
      // This call deliberately bypasses forTenant. A normal company page must contain data.
      assert.deepEqual((await listOrders(plain, companyA, { limit: 5 })).orders, []);
      assert.deepEqual((await plain.query("SELECT order_id FROM sales.orders")).rows, []);
      for (const table of internal) {
        await assert.rejects(plain.query(`SELECT 1 FROM ${table} LIMIT 1`), { code: "42501" });
      }
      const surfaces = await plain.query(`
        SELECT
          EXISTS (SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
            WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
            AND p.prosecdef AND has_schema_privilege(n.oid, 'USAGE') AND has_function_privilege(p.oid, 'EXECUTE')) AS unsafe_function,
          EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
            WHERE n.nspname NOT LIKE 'pg_%' AND n.nspname <> 'information_schema'
            AND (c.relkind='m' OR (c.relkind='v' AND NOT coalesce(c.reloptions @> ARRAY['security_invoker=true'], false)))
            AND has_schema_privilege(n.oid, 'USAGE') AND has_table_privilege(c.oid, 'SELECT')) AS unsafe_view
      `);
      assert.deepEqual(surfaces.rows[0], { unsafe_function: false, unsafe_view: false });
      await plain.query("BEGIN");
      await plain.query("SELECT set_config('app.tenant_id',$1,true)", [companyA]);
      await rejectedCrossCompanyInsert(plain);
      await plain.query("ROLLBACK");
      assert.deepEqual((await plain.query("SELECT order_id FROM sales.orders")).rows, []);
    } finally {
      await plain.end();
    }

    const a = { connectionString: connectorUrl.href, organizationId: companyA };
    const b = { ...a, organizationId: companyB };
    await forTenant(a, "read", async (client, orgId) => {
      for (const table of readable) {
        const { rows } = await client.query(`SELECT DISTINCT org_id FROM ${table}`);
        assert.deepEqual(rows, [{ org_id: companyA }], table);
      }
      assert.equal((await describeSchema(client)).tables.length, 5);
      for (const namedQuestion of question.options) {
        const result = await answerQuestion(client, orgId, { question: namedQuestion, limit: 2 });
        assert.ok(result.rows.length > 0, namedQuestion);
        assert.doesNotMatch(JSON.stringify(result), /Private|2027-/);
      }
      const totals = await compareDesigns(client, orgId, { question: "monthly_revenue" });
      assert.deepEqual(totals.flat, totals.normalized);
      assert.equal(totals.normalized.length, 12);
      const cities = await compareDesigns(client, orgId, { question: "revenue_by_city" });
      assert.deepEqual(cities.conflicts[0].spreadsheet_cities, ["Portland", "Seattle"]);
      assert.doesNotMatch(JSON.stringify(cities), /Private/);
      for (const group_by of ["month", "product", "customer"] as const) {
        const summary = await summarizeSales(client, orgId, { group_by, limit: 2 });
        assert.equal(summary.rows.length, 2);
        assert.doesNotMatch(JSON.stringify(summary), /Private|2027-/);
      }
      const all = await listOrders(client, orgId, { limit: 5 });
      assert.ok(all.next_cursor);
      const following = await listOrders(client, orgId, { limit: 5, cursor: all.next_cursor });
      assert.ok(following.orders.every(order => !all.orders.some(prev => prev.order_id === order.order_id)));
      const filtered = await listOrders(client, orgId, { limit: 5, from: "2026-01-01", through: "2026-01-31", customer_id: 1, product_id: 1 });
      assert.ok(filtered.orders.length > 0);
      assert.ok(filtered.orders.every(order => order.customer_id === 1 && order.sold_on.startsWith("2026-01")));
      await assert.rejects(listOrders(client, orgId, { limit: 5, cursor: "invalid" }), /cursor is invalid/);

      // Removing the application filter stays invisible when RLS is active.
      const rlsOnly = await listOrders(withoutCompanyFilter(client), orgId, { limit: 5 });
      assert.deepEqual(rlsOnly, all);
    });

    await forTenant(b, "read", async (client, orgId) => {
      for (const table of readable) {
        const { rows } = await client.query(`SELECT DISTINCT org_id FROM ${table}`);
        assert.deepEqual(rows, [{ org_id: companyB }], table);
      }
      assert.deepEqual((await summarizeSales(client, orgId, { group_by: "month" })).rows,
        [{ month: "2027-01", revenue: "999.00" }]);
    });

    const inventoryFixtures = await admin.query(`
      INSERT INTO inventory.suppliers (org_id, name, email, lead_days)
      VALUES ('step21-company-a', 'A Supplier', 'a@fixture.test', 4),
             ('step21-company-b', 'Private B Supplier', 'b@fixture.test', 9)
      RETURNING org_id, supplier_id
    `);
    const inventorySuppliers = await admin.query(`
      INSERT INTO inventory.products (org_id, sku, name, reorder_point, unit_cost)
      VALUES ('step21-company-a', 'A-LOW', 'A low stock', 5, 2),
             ('step21-company-b', 'B-PRIVATE', 'B private stock', 7, 3)
      RETURNING org_id, product_id
    `);
    const aSupplier = inventoryFixtures.rows.find(row => row.org_id === companyA).supplier_id;
    const bSupplier = inventoryFixtures.rows.find(row => row.org_id === companyB).supplier_id;
    const aProduct = inventorySuppliers.rows.find(row => row.org_id === companyA).product_id;
    const bProduct = inventorySuppliers.rows.find(row => row.org_id === companyB).product_id;
    await admin.query(`INSERT INTO inventory.stock_movements (org_id, product_id, quantity, reason)
      VALUES ($1, $2, 2, 'fixture'), ($3, $4, 1, 'private fixture')`, [companyA, aProduct, companyB, bProduct]);
    const companyAStock = await forTenant(a, "read", client => listInventory(client, companyA, { low_stock_only: false, limit: 20 }));
    const companyBStock = await forTenant(b, "read", client => listInventory(client, companyB, { low_stock_only: false, limit: 20 }));
    assert.deepEqual(companyAStock.products.map(product => product.product_id), [aProduct]);
    assert.deepEqual(companyBStock.products.map(product => product.product_id), [bProduct]);
    assert.equal((await forTenant(a, "read", client => inventoryKpis(client, companyA))).low_stock, 1);
    assert.equal((await forTenant(b, "read", client => inventoryKpis(client, companyB))).low_stock, 1);
    assert.deepEqual((await forTenant(a, "read", client => listSuppliers(client, companyA))).suppliers.map(supplier => supplier.supplier_id), [aSupplier]);
    assert.deepEqual((await forTenant(b, "read", client => listSuppliers(client, companyB))).suppliers.map(supplier => supplier.supplier_id), [bSupplier]);
    await assert.rejects(forTenant(a, "write", client => createPurchaseOrder(client, companyA, "test-user", {
      supplier_id: bSupplier, items: [{ product_id: aProduct, quantity: 1 }]
    })), /Supplier not found in this company/);
    await assert.rejects(forTenant(a, "write", client => createPurchaseOrder(client, companyA, "test-user", {
      supplier_id: aSupplier, items: [{ product_id: bProduct, quantity: 1 }]
    })), /products were not found in this company/);

    // The same reads under a test-only bypass role must still obey their explicit filters.
    assert.equal((await listOrders(admin, companyA, { limit: 1 })).orders[0].sold_on.startsWith("2026-"), true);
    assert.equal((await listOrders(withoutCompanyFilter(admin), companyA, { limit: 1 })).orders[0].sold_on, "2027-01-05");
    for (const namedQuestion of question.options) {
      const ordinary = await forTenant(a, "read", (c, id) => answerQuestion(c, id, { question: namedQuestion }));
      assert.deepEqual(await answerQuestion(admin, companyA, { question: namedQuestion }), ordinary);
    }
    assert.deepEqual(
      await compareDesigns(admin, companyA, { question: "revenue_by_city" }),
      await forTenant(a, "read", (c, id) => compareDesigns(c, id, { question: "revenue_by_city" }))
    );

    const input = { customer_id: 1, sold_on: "2026-11-30", request_id: randomUUID(), items: [{ product_id: 1, quantity: 2 }] };
    const before = await forTenant(a, "read", async client => (await client.query("SELECT count(*)::int AS count FROM sales.orders WHERE org_id=$1", [companyA])).rows[0].count);
    for (const invalid of [
      { ...input, customer_id: 999 },
      { ...input, items: [{ product_id: 1, quantity: 1 }, { product_id: 999, quantity: 1 }] },
      { ...input, items: [{ product_id: 1000, quantity: 1 }] }
    ]) {
      await assert.rejects(forTenant(a, "write", (c, id) => createOrder(c, id, invalid, "fixture")), /Customer or product not found/);
    }
    assert.equal(await forTenant(a, "read", async client => (await client.query("SELECT count(*)::int AS count FROM sales.orders WHERE org_id=$1", [companyA])).rows[0].count), before);
    assert.equal(createOrderInput.safeParse({ ...input, org_id: companyB }).success, false);
    assert.equal(createOrderInput.safeParse({ ...input, items: [input.items[0], input.items[0]] }).success, false);

    const attempts = await Promise.all([
      forTenant(a, "write", (c, id) => createOrder(c, id, input, "fixture")),
      forTenant(a, "write", (c, id) => createOrder(c, id, input, "fixture"))
    ]);
    assert.deepEqual(attempts.map(order => order.reused).sort(), [false, true]);
    assert.equal(attempts[0].order_id, attempts[1].order_id);
    assert.equal(attempts[0].total, "9.00");
    await assert.rejects(forTenant(a, "write", (c, id) => createOrder(c, id, {
      ...input, items: [{ product_id: 1, quantity: 3 }]
    }, "fixture")), /request ID belongs to a different order/);
    const own = await forTenant(b, "write", (c, id) => createOrder(c, id, input, "fixture"));
    assert.equal(own.total, "20.00");
    assert.equal(own.reused, false);

    // Plant the bad policy only in a transaction, and roll it back after observing the leak.
    await admin.query("BEGIN");
    try {
      await admin.query("ALTER POLICY tenant_scope ON sales.orders WITH CHECK (true)");
      await admin.query("SET LOCAL ROLE stockroom_step21_connector");
      await admin.query("SELECT set_config('app.tenant_id',$1,true)", [companyA]);
      await assert.rejects(rejectedCrossCompanyInsert(admin), { name: "AssertionError" });
    } finally {
      await admin.query("ROLLBACK");
    }
    await forTenant(a, "write", client => rejectedCrossCompanyInsert(client));
  } finally {
    await owner.end();
    await admin.end();
  }
});

