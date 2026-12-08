import { pathToFileURL } from "node:url";
import { withOwner } from "./database.ts";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function seedInventory(connectionString: string | undefined, orgId: string | undefined) {
  if (!orgId || !uuid.test(orgId)) throw new Error("Pass the destination company UUID from Step 21 D1.");
  return withOwner(connectionString, async client => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);
    const existing = await client.query("SELECT 1 FROM inventory.products WHERE org_id = $1 LIMIT 1", [orgId]);
    if (existing.rowCount) return false;
    const suppliers = await client.query(
      `INSERT INTO inventory.suppliers (org_id, name, email, lead_days) VALUES
       ($1, 'Northstar Supply', 'orders@northstar.example', 7),
       ($1, 'Harbor Wholesale', 'buying@harbor.example', 14)
       RETURNING supplier_id`, [orgId]);
    const products = await client.query(
      `INSERT INTO inventory.products (org_id, sku, name, reorder_point, unit_cost) VALUES
       ($1, 'TOTE-001', 'Insulated Storage Tote', 20, 18.50),
       ($1, 'LBL-002', 'Barcode Labels', 100, 0.35),
       ($1, 'PACK-003', 'Packing Tape', 30, 3.25)
       RETURNING product_id, sku`, [orgId]);
    const quantities: Record<string, number> = { 'TOTE-001': 12, 'LBL-002': 250, 'PACK-003': 8 };
    for (const product of products.rows) {
      await client.query(
        `INSERT INTO inventory.stock_movements (org_id, product_id, quantity, reason) VALUES ($1, $2, $3, 'opening balance')`,
        [orgId, product.product_id, quantities[product.sku] ?? 0]);
    }
    return { supplierId: Number(suppliers.rows[0].supplier_id), productIds: products.rows.map(row => Number(row.product_id)) };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await seedInventory(process.env.MIGRATION_DATABASE_URL ?? process.env.MIGRATION_DATABASE_URL_SHARED_PRODUCTION, process.argv[2]);
    console.log(result ? "Seeded inventory products, suppliers, and opening stock." : "This company already has inventory data.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Inventory seeding failed.");
    process.exitCode = 1;
  }
}
