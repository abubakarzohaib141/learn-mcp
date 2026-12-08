import { z } from "zod";
import { forTenant } from "./database";
import { tenantKey, type TenantContext } from "./tenant";
import { tenantDatabase } from "./tenant-router";

export const settingsSchema = z.strictObject({
  currency: z.string().regex(/^[A-Z]{3}$/),
  fiscal_year_start_month: z.number().int().min(1).max(12),
  sales_threshold: z.string().regex(/^\d{1,10}(\.\d{1,2})?$/)
});

const defaults: z.infer<typeof settingsSchema> = {
  currency: "USD",
  fiscal_year_start_month: 1,
  sales_threshold: "0.00"
};

export async function getSettings(ctx: TenantContext, bindings: Env) {
  const key = tenantKey(ctx, "settings");
  const cached = settingsSchema.safeParse(await bindings.COMPANY_SETTINGS.get(key, "json"));
  if (cached.success) return cached.data;

  const settings = await forTenant(tenantDatabase(ctx, bindings), "read", async (client, orgId) => {
    const { rows } = await client.query(
      "SELECT currency, fiscal_year_start_month, sales_threshold FROM sales.company_settings WHERE org_id = $1",
      [orgId]
    );
    return rows.length ? settingsSchema.parse(rows[0]) : defaults;
  });
  await bindings.COMPANY_SETTINGS.put(key, JSON.stringify(settings), { expirationTtl: 60 });
  return settings;
}

export async function updateSettings(ctx: TenantContext, bindings: Env, settings: z.infer<typeof settingsSchema>) {
  const saved = await forTenant(tenantDatabase(ctx, bindings), "write", async (client, orgId) => {
    const { rows } = await client.query(
      `INSERT INTO sales.company_settings (org_id, currency, fiscal_year_start_month, sales_threshold)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (org_id) DO UPDATE SET currency = EXCLUDED.currency,
         fiscal_year_start_month = EXCLUDED.fiscal_year_start_month, sales_threshold = EXCLUDED.sales_threshold
       RETURNING currency, fiscal_year_start_month, sales_threshold`,
      [orgId, settings.currency, settings.fiscal_year_start_month, settings.sales_threshold]
    );
    return settingsSchema.parse(rows[0]);
  });
  await bindings.COMPANY_SETTINGS.delete(tenantKey(ctx, "settings"));
  return saved;
}

