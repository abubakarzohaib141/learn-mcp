import { pathToFileURL } from "node:url";
import { withOwner } from "./database.ts";

const demoOrg = "stockroom-demo";
const copies = [
  ["staging.flat_sales", "source_row, order_id, sold_on, customer_id, customer_name, customer_email, city, items"],
  ["sales.customers", "customer_id, name, email, city"],
  ["sales.categories", "category_id, name"],
  ["sales.products", "product_id, category_id, name, catalog_price, description"],
  ["sales.orders", "order_id, customer_id, sold_on"],
  ["sales.order_items", "order_id, line_no, product_id, quantity, unit_price"]
] as const;

export async function seedDemo(connectionString: string | undefined, orgId: string | undefined) {
  if (!orgId || !/^[a-zA-Z0-9_-]{1,128}$/.test(orgId) || orgId === demoOrg) {
    throw new Error("Provide a valid destination company ID from the Step 21 D1 membership record.");
  }
  return withOwner(connectionString, async client => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
    const marker = await client.query(`
      INSERT INTO staging.demo_seeded (org_id) VALUES ($1)
      ON CONFLICT DO NOTHING RETURNING org_id
    `, [orgId]);
    if (marker.rowCount === 0) return false;
    for (const [table, columns] of copies) {
      const existing = await client.query(`SELECT 1 FROM ${table} WHERE org_id = $1 LIMIT 1`, [orgId]);
      if (existing.rowCount) throw new Error("The destination company already has sales data.");
      // Forced RLS makes the source and destination visible in separate tenant contexts.
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [demoOrg]);
      const { rows: [source] } = await client.query<{ payload: string | null }>(`
        SELECT jsonb_agg(to_jsonb(d))::text AS payload
        FROM (SELECT ${columns} FROM ${table} WHERE org_id = $1) d
      `, [demoOrg]);
      if (!source.payload) throw new Error("Run the migrations before seeding a company.");
      await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
      const copy = await client.query(`
        INSERT INTO ${table} (org_id, ${columns})
        SELECT $1, ${columns} FROM jsonb_populate_recordset(NULL::${table}, $2::jsonb)
      `, [orgId, source.payload]);
      if (!copy.rowCount) throw new Error("Run the migrations before seeding a company.");
    }
    return true;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const orgId = process.argv[2];
    if (!orgId || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(orgId)) {
      console.error("Pass the actual company UUID from Step 21 D1.");
      process.exit(1);
    }
    const connectionString = process.env.MIGRATION_DATABASE_URL ?? process.env.MIGRATION_DATABASE_URL_SHARED_PRODUCTION;
    const copied = await seedDemo(connectionString, orgId);
    console.log(copied ? "Copied sample sales into the company." : "This company already has the sample sales.");
  } catch {
    console.error("Seeding failed. Check the Step 21 owner connection, migrations, and destination company.");
    process.exitCode = 1;
  }
}

