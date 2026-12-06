import assert from "node:assert/strict";
import { test } from "node:test";
import pg from "pg";
import { answerQuestion, compareDesigns, describeSchema, question, withSalesDatabase } from "../src/sales.ts";
import { migrate } from "../scripts/migrate.ts";
import { seedDemo } from "../scripts/seed.ts";

test("migrate and query an isolated PostgreSQL database", async () => {
  const connection = process.env.TEST_DATABASE_URL;
  assert.ok(connection, "Start a disposable Postgres instance and set TEST_DATABASE_URL.");
  const url = new URL(connection);
  assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname));
  assert.match(url.pathname, /^\/step05_test_[a-z0-9_]+$/);

  const setup = new pg.Client({ connectionString: connection });
  setup.on("error", () => console.error("Local test database connection lost."));
  await setup.connect();
  try {
    assert.equal((await migrate(connection)).length, 4);
    assert.deepEqual(await migrate(connection), []);
    assert.equal(await seedDemo(connection, "test-company-a"), true);
    assert.equal(await seedDemo(connection, "test-company-a"), false);

    await setup.query(`
      INSERT INTO sales.categories VALUES ('test-company-b', 1, 'Private category');
      INSERT INTO sales.products VALUES ('test-company-b', 1, 1, 'Private product', 10);
      INSERT INTO sales.customers VALUES ('test-company-b', 1, 'Private customer', 'private@example.com', 'Private city');
      INSERT INTO sales.orders VALUES ('test-company-b', 1, 1, '2026-01-05');
      INSERT INTO sales.order_items VALUES ('test-company-b', 1, 1, 1, 1, 999);
      INSERT INTO staging.flat_sales VALUES ('test-company-b', 1, 1, '2026-01-05', 1,
        'Private customer', 'private@example.com', 'Private city', '[{"quantity":1,"unit_price":999}]');
    `);
    await assert.rejects(
      setup.query("INSERT INTO sales.orders VALUES ('test-company-c', 2, 1, '2026-01-05')"),
      { code: "23503" }
    );
    await assert.rejects(seedDemo(connection, "test-company-b"), /already has sales data/);

    await withSalesDatabase(connection, async client => {
      const description = await describeSchema(client);
      assert.equal(description.tables.length, 5);
      assert.ok(description.tables.find(table => table.table_name === "order_items")?.keys
        .some(key => key.startsWith("FOREIGN KEY (org_id, product_id)")));
      for (const namedQuestion of question.options) {
        const data = await answerQuestion(client, "test-company-a", { question: namedQuestion, limit: 2 });
        assert.ok(data.rows.length > 0, namedQuestion);
        assert.ok(data.rows.length <= 2, namedQuestion);
        assert.doesNotMatch(JSON.stringify(data.rows), /Private/);
      }
      const january = await answerQuestion(client, "test-company-b", { question: "monthly_revenue", month: "2026-01" });
      assert.deepEqual(january.rows, [{ month: "2026-01", revenue: "999.00" }]);
      assert.deepEqual((await answerQuestion(client, "test-company-b", {
        question: "monthly_revenue", month: "2026-02"
      })).rows, []);
      assert.deepEqual((await answerQuestion(client, "empty-company", {
        question: "monthly_revenue"
      })).rows, []);
      const totals = await compareDesigns(client, "test-company-a", { question: "monthly_revenue" });
      assert.equal(totals.normalized.length, 12);
      assert.deepEqual(totals.flat, totals.normalized);
      assert.equal(totals.grouped_rows, 8);
      const cities = await compareDesigns(client, "test-company-a", { question: "revenue_by_city" });
      assert.notDeepEqual(cities.flat, cities.normalized);
      assert.deepEqual(cities.conflicts, [{
        customer_id: 1, spreadsheet_cities: ["Portland", "Seattle"], customer_city: "Portland"
      }]);
      assert.doesNotMatch(JSON.stringify(cities), /Private city/);
      const emptyComparison = await compareDesigns(client, "empty-company", { question: "revenue_by_city" });
      assert.deepEqual(emptyComparison.flat, []);
      assert.deepEqual(emptyComparison.normalized, []);
      assert.deepEqual(emptyComparison.conflicts, []);
    });
  } finally {
    await setup.end();
  }
});
