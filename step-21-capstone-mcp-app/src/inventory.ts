import { z } from "zod";
import type pg from "pg";

export const inventoryListInput = z.strictObject({ low_stock_only: z.boolean().default(false), limit: z.number().int().min(1).max(50).default(20) });
export const inventoryListOutput = z.strictObject({ business_name: z.string().nullable(), currency: z.string().regex(/^[A-Z]{3}$/), products: z.array(z.object({ product_id: z.number().int(), sku: z.string(), name: z.string(), category: z.string(), weight_gm: z.number().int().nullable(), selling_price: z.string().nullable(), on_hand: z.number().int(), reorder_point: z.number().int(), unit_cost: z.string() })) });
export const supplierOutput = z.strictObject({ suppliers: z.array(z.object({ supplier_id: z.number().int(), name: z.string(), email: z.email(), lead_days: z.number().int() })) });
export const kpiOutput = z.strictObject({ business_name: z.string().nullable(), currency: z.string().regex(/^[A-Z]{3}$/), products_count: z.number().int(), low_stock: z.number().int(), inventory_value: z.string() });
export const purchaseOrderInput = z.strictObject({ supplier_id: z.number().int().positive(), items: z.array(z.object({ product_id: z.number().int().positive(), quantity: z.number().int().positive().max(100000) })).min(1).max(50) });
export const purchaseOrderOutput = z.strictObject({ po_id: z.number().int(), status: z.literal("draft"), supplier_id: z.number().int(), items: z.number().int() });

export async function listInventory(client: pg.Client, orgId: string, input: z.infer<typeof inventoryListInput>) {
  const { rows } = await client.query(`SELECT p.product_id, p.sku, p.name, p.category, p.weight_gm,
    p.selling_price::text, COALESCE(SUM(m.quantity), 0)::int AS on_hand,
    p.reorder_point, p.unit_cost::text
    FROM inventory.products p LEFT JOIN inventory.stock_movements m USING (org_id, product_id)
    WHERE p.org_id = $1 GROUP BY p.product_id, p.sku, p.name, p.category, p.weight_gm,
      p.selling_price, p.reorder_point, p.unit_cost
    HAVING NOT $3 OR COALESCE(SUM(m.quantity), 0) <= p.reorder_point
    ORDER BY p.name LIMIT $2`, [orgId, input.limit, input.low_stock_only]);
  const { rows: [profile] } = await client.query("SELECT business_name, currency FROM inventory.business_profiles WHERE org_id = $1", [orgId]);
  const products = rows.map(row => ({ ...row, product_id: Number(row.product_id), weight_gm: row.weight_gm === null ? null : Number(row.weight_gm), on_hand: Number(row.on_hand), reorder_point: Number(row.reorder_point) }));
  return inventoryListOutput.parse({ business_name: profile?.business_name ?? null, currency: profile?.currency ?? "USD", products });
}

export async function listSuppliers(client: pg.Client, orgId: string) {
  const { rows } = await client.query("SELECT supplier_id, name, email, lead_days FROM inventory.suppliers WHERE org_id = $1 ORDER BY name", [orgId]);
  return supplierOutput.parse({ suppliers: rows.map(row => ({ ...row, supplier_id: Number(row.supplier_id), lead_days: Number(row.lead_days) })) });
}

export async function inventoryKpis(client: pg.Client, orgId: string) {
  const { rows: [row] } = await client.query(`SELECT COUNT(*)::int AS products,
    COUNT(*) FILTER (WHERE COALESCE(s.on_hand,0) <= p.reorder_point)::int AS low_stock,
    COALESCE(SUM(COALESCE(s.on_hand,0) * p.unit_cost),0)::numeric(12,2)::text AS inventory_value
    FROM inventory.products p LEFT JOIN (SELECT org_id, product_id, SUM(quantity)::int AS on_hand FROM inventory.stock_movements WHERE org_id = $1 GROUP BY org_id, product_id) s ON s.org_id = p.org_id AND s.product_id = p.product_id WHERE p.org_id = $1`, [orgId]);
  const { rows: [profile] } = await client.query("SELECT business_name, currency FROM inventory.business_profiles WHERE org_id = $1", [orgId]);
  return kpiOutput.parse({ business_name: profile?.business_name ?? null, currency: profile?.currency ?? "USD", products_count: Number(row.products), low_stock: Number(row.low_stock), inventory_value: row.inventory_value });
}

export async function createPurchaseOrder(client: pg.Client, orgId: string, userId: string, input: z.infer<typeof purchaseOrderInput>) {
  const supplier = await client.query("SELECT 1 FROM inventory.suppliers WHERE org_id = $1 AND supplier_id = $2", [orgId, input.supplier_id]);
  if (!supplier.rowCount) throw new Error("Supplier not found in this company.");
  const productIds = input.items.map(item => item.product_id);
  const products = await client.query("SELECT product_id, unit_cost FROM inventory.products WHERE org_id = $1 AND product_id = ANY($2::int[])", [orgId, productIds]);
  if (products.rowCount !== input.items.length) throw new Error("One or more products were not found in this company.");
  const { rows: [po] } = await client.query("INSERT INTO inventory.purchase_orders (org_id, supplier_id, created_by) VALUES ($1,$2,$3) RETURNING po_id, supplier_id", [orgId, input.supplier_id, userId]);
  for (const [index, item] of input.items.entries()) {
    const price = products.rows.find(row => Number(row.product_id) === item.product_id)?.unit_cost ?? 0;
    await client.query("INSERT INTO inventory.purchase_order_items (org_id, po_id, line_no, product_id, quantity, unit_cost) VALUES ($1,$2,$3,$4,$5,$6)", [orgId, po.po_id, index + 1, item.product_id, item.quantity, price]);
  }
  return purchaseOrderOutput.parse({ po_id: Number(po.po_id), status: "draft", supplier_id: Number(po.supplier_id), items: input.items.length });
}
