import { z } from "zod";
import { forTenant } from "./database";
import type { TenantContext } from "./tenant";
import { tenantDatabase } from "./tenant-router";

const entries = z.array(z.string().trim().min(1).max(200)).max(8);
export const playbookInput = z.strictObject({
  monthly_target_usd: z.number().int().min(0).max(100_000_000),
  product_terms: entries,
  sign_off_steps: entries
});
export const playbookOutput = z.object({ updated: z.literal(true) });
export type PlaybookSettings = z.infer<typeof playbookInput>;

export function readPlaybook(ctx: TenantContext, bindings: Env) {
  return forTenant(tenantDatabase(ctx, bindings), "read", async (client, orgId) => {
    const { rows } = await client.query(`
      SELECT monthly_target_usd, product_terms, sign_off_steps FROM sales.company_playbooks WHERE org_id = $1
    `, [orgId]);
    return rows.length ? playbookInput.parse(rows[0]) : undefined;
  });
}

export async function updatePlaybook(ctx: TenantContext, bindings: Env, data: PlaybookSettings) {
  await forTenant(tenantDatabase(ctx, bindings), "write", (client, orgId) => client.query(`
    INSERT INTO sales.company_playbooks (org_id, monthly_target_usd, product_terms, sign_off_steps)
    VALUES ($1, $2, $3::jsonb, $4::jsonb)
    ON CONFLICT (org_id) DO UPDATE SET monthly_target_usd = EXCLUDED.monthly_target_usd,
      product_terms = EXCLUDED.product_terms, sign_off_steps = EXCLUDED.sign_off_steps
  `, [orgId, data.monthly_target_usd, JSON.stringify(data.product_terms), JSON.stringify(data.sign_off_steps)]));
  return { updated: true as const };
}

