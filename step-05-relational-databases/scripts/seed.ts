import { pathToFileURL } from "node:url";
import { withOwner } from "./database.ts";

const demoOrg = "stockroom-demo";
const copies = [
  ["staging.flat_sales", "source_row, order_id, sold_on, customer_id, customer_name, customer_email, city, items"],
  ["sales.customers", "customer_id, name, email, city"],
  ["sales.categories", "category_id, name"],
  ["sales.products", "product_id, category_id, name, catalog_price"],
  ["sales.orders", "order_id, customer_id, sold_on"],
  ["sales.order_items", "order_id, line_no, product_id, quantity, unit_price"]
] as const;

export async function seedDemo(connectionString: string | undefined, orgId: string | undefined) {
  if (!orgId || !/^[a-zA-Z0-9_-]{1,128}$/.test(orgId) || orgId === demoOrg) {
    throw new Error("Provide a valid destination company ID from the Step 05 D1 membership record.");
  }
  return withOwner(connectionString, async client => {
    const marker = await client.query(`
      INSERT INTO staging.demo_seeded (org_id) VALUES ($1)
      ON CONFLICT DO NOTHING RETURNING org_id
    `, [orgId]);
    if (marker.rowCount === 0) return false;
    for (const [table, columns] of copies) {
      const existing = await client.query(`SELECT 1 FROM ${table} WHERE org_id = $1 LIMIT 1`, [orgId]);
      if (existing.rowCount) throw new Error("The destination company already has sales data.");
      const copy = await client.query(`
        INSERT INTO ${table} (org_id, ${columns})
        SELECT $1, ${columns} FROM ${table} WHERE org_id = $2
      `, [orgId, demoOrg]);
      if (!copy.rowCount) throw new Error("Run the migrations before seeding a company.");
    }
    return true;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const copied = await seedDemo(process.env.MIGRATION_DATABASE_URL, process.argv[2]);
    console.log(copied ? "Copied sample sales into the company." : "This company already has the sample sales.");
  } catch {
    console.error("Seeding failed. Check the Step 05 owner connection, migrations, and destination company.");
    process.exitCode = 1;
  }
}
