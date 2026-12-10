import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { z } from "zod";
import { withOwner } from "./database.ts";

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const importSchema = z.strictObject({
  business: z.strictObject({
    name: z.string().trim().min(1).max(200),
    business_type: z.string().trim().min(1).max(100),
    currency: z.string().regex(/^[A-Z]{3}$/),
    facebook_page: z.url().refine(value => value.startsWith("https://"))
  }),
  products: z.array(z.strictObject({
    name: z.string().trim().min(1).max(200),
    sku: z.string().trim().min(1).max(80),
    category: z.string().trim().min(1).max(100),
    weight_gm: z.number().int().positive(),
    selling_price: z.number().nonnegative(),
    cost_price: z.number().nonnegative(),
    quantity_in_stock: z.number().int().nonnegative(),
    reorder_level: z.number().int().nonnegative()
  })).min(1).max(100)
});

type CompanyImport = z.infer<typeof importSchema>;

export async function importCompanyData(connectionString: string | undefined, orgId: string | undefined, data: CompanyImport) {
  if (!orgId || !uuid.test(orgId)) throw new Error("Pass the company UUID from Step 21 D1.");
  return withOwner(connectionString, async client => {
    await client.query("SELECT set_config('app.tenant_id', $1, true)", [orgId]);

    const profile = await client.query(
      "SELECT business_name, business_type, currency, facebook_page FROM inventory.business_profiles WHERE org_id = $1",
      [orgId]
    );
    if (profile.rowCount) {
      const row = profile.rows[0];
      if (row.business_name !== data.business.name || row.business_type !== data.business.business_type ||
          row.currency !== data.business.currency || row.facebook_page !== data.business.facebook_page) {
        throw new Error("This company already has a different business profile; no data was changed.");
      }
    } else {
      await client.query(
        `INSERT INTO inventory.business_profiles (org_id, business_name, business_type, currency, facebook_page)
         VALUES ($1, $2, $3, $4, $5)`,
        [orgId, data.business.name, data.business.business_type, data.business.currency, data.business.facebook_page]
      );
    }

    await client.query(`
      INSERT INTO sales.company_settings (org_id, currency, fiscal_year_start_month, sales_threshold)
      VALUES ($1, $2, 1, 0)
      ON CONFLICT (org_id) DO UPDATE SET currency = EXCLUDED.currency
    `, [orgId, data.business.currency]);

    const results: string[] = [];
    for (const item of data.products) {
      const existing = await client.query(`
        SELECT p.product_id, p.name, p.category, p.weight_gm, p.selling_price::text,
          p.unit_cost::text, p.reorder_point, COALESCE(SUM(m.quantity), 0)::int AS on_hand
        FROM inventory.products p
        LEFT JOIN inventory.stock_movements m USING (org_id, product_id)
        WHERE p.org_id = $1 AND p.sku = $2
        GROUP BY p.product_id, p.name, p.category, p.weight_gm, p.selling_price,
          p.unit_cost, p.reorder_point
      `, [orgId, item.sku]);
      if (existing.rowCount) {
        const row = existing.rows[0];
        const same = row.name === item.name && row.category === item.category &&
          Number(row.weight_gm) === item.weight_gm && Number(row.selling_price) === item.selling_price &&
          Number(row.unit_cost) === item.cost_price && Number(row.reorder_point) === item.reorder_level &&
          Number(row.on_hand) === item.quantity_in_stock;
        if (!same) throw new Error(`SKU ${item.sku} already exists with different values; no data was changed.`);
        results.push(`${item.sku}: already present, unchanged`);
        continue;
      }

      const inserted = await client.query(`
        INSERT INTO inventory.products
          (org_id, sku, name, category, weight_gm, selling_price, reorder_point, unit_cost)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
        RETURNING product_id
      `, [orgId, item.sku, item.name, item.category, item.weight_gm, item.selling_price,
        item.reorder_level, item.cost_price]);
      if (item.quantity_in_stock > 0) {
        await client.query(
          `INSERT INTO inventory.stock_movements (org_id, product_id, quantity, reason)
           VALUES ($1, $2, $3, $4)`,
          [orgId, inserted.rows[0].product_id, item.quantity_in_stock, `Opening stock import ${item.sku}`]
        );
      }
      results.push(`${item.sku}: added`);
    }
    return results;
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [, , fileName, orgId, target] = process.argv;
    if (!fileName) throw new Error("Pass the JSON file path, company UUID, and database target.");
    if (!target || !/^(shared|enterprise)_(dev|staging|production)$/.test(target)) {
      throw new Error("Database target must be shared_dev, shared_staging, shared_production, enterprise_dev, enterprise_staging, or enterprise_production.");
    }
    const data = importSchema.parse(JSON.parse(await readFile(fileName, "utf8")));
    const connection = process.env[`MIGRATION_DATABASE_URL_${target.toUpperCase()}`];
    const result = await importCompanyData(connection, orgId, data);
    console.log(`Imported company profile and product records for ${orgId} in ${target}.`);
    for (const line of result) console.log(line);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Company data import failed.");
    process.exitCode = 1;
  }
}
