import { z } from "zod";
import { forTenant } from "./database";
import { tenantDatabase } from "./tenant-router";
import type { TenantContext } from "./tenant";
import type { TenantRoute } from "./tenant";

export const planName = z.enum(["free", "pro", "team"]);
export const planOutput = z.strictObject({
  plan: planName,
  status: z.enum(["active", "past_due", "canceled"]),
  monthly_limit: z.number().int().positive(),
  used: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(),
  period: z.string().regex(/^\d{4}-\d{2}$/)
});
export const checkoutInput = z.strictObject({ plan: z.enum(["pro", "team"]) });
export const checkoutOutput = z.strictObject({ plan: z.enum(["pro", "team"]), checkout_url: z.url() });

const limits: Record<z.infer<typeof planName>, number> = { free: 100, pro: 2_000, team: 10_000 };

function monthKey() {
  const now = new Date();
  return `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
}

export async function getPlan(ctx: TenantContext, bindings: Env) {
  return forTenant(tenantDatabase(ctx, bindings), "read", async (client, orgId) => {
    const period = monthKey();
    const plan = await client.query<{ plan: z.infer<typeof planName>; status: "active" | "past_due" | "canceled" }>(
      "SELECT plan, status FROM billing.company_plans WHERE org_id = $1", [orgId]);
    const usage = await client.query<{ calls: number }>(
      "SELECT calls FROM billing.usage_counters WHERE org_id = $1 AND period = $2", [orgId, period]);
    const status = plan.rows[0]?.status ?? "active";
    const selected = status === "canceled" ? "free" : planName.parse(plan.rows[0]?.plan ?? "free");
    const used = Number(usage.rows[0]?.calls ?? 0);
    const monthly_limit = limits[selected];
    return planOutput.parse({ plan: selected, status, monthly_limit, used, remaining: Math.max(0, monthly_limit - used), period });
  });
}

export async function admitUsage(ctx: TenantContext, bindings: Env) {
  return forTenant(tenantDatabase(ctx, bindings), "write", async (client, orgId) => {
    const period = monthKey();
    const row = await client.query<{ plan: z.infer<typeof planName>; status: "active" | "past_due" | "canceled" }>(
      "SELECT plan, status FROM billing.company_plans WHERE org_id = $1", [orgId]);
    const selected = planName.parse(row.rows[0]?.plan ?? "free");
    const status = row.rows[0]?.status ?? "active";
    const limit = limits[selected];
    const usage = await client.query<{ calls: number }>(
      `INSERT INTO billing.usage_counters (org_id, period, calls) VALUES ($1, $2, 1)
       ON CONFLICT (org_id, period) DO UPDATE SET calls = billing.usage_counters.calls + 1, updated_at = now()
       RETURNING calls`, [orgId, period]);
    const used = Number(usage.rows[0]?.calls ?? 0);
    if (status !== "active" || used > limit) {
      await client.query("UPDATE billing.usage_counters SET calls = calls - 1 WHERE org_id = $1 AND period = $2", [orgId, period]);
      return { allowed: false as const, plan: selected, monthly_limit: limit, used: Math.max(0, used - 1), period };
    }
    return { allowed: true as const, plan: selected, monthly_limit: limit, used, period };
  });
}

export async function createCheckout(ctx: TenantContext, bindings: Env, plan: "pro" | "team") {
  const secret = bindings.STRIPE_SECRET_KEY;
  const price = plan === "pro" ? bindings.STRIPE_PRICE_PRO : bindings.STRIPE_PRICE_TEAM;
  if (!secret || !price) throw new Error("Stripe test-mode configuration is missing.");
  const body = new URLSearchParams({ mode: "subscription", "line_items[0][price]": price, "line_items[0][quantity]": "1", success_url: `${bindings.BETTER_AUTH_URL}/billing/success`, cancel_url: `${bindings.BETTER_AUTH_URL}/billing/cancel`, client_reference_id: ctx.orgId, "metadata[org_id]": ctx.orgId, "metadata[plan]": plan, "subscription_data[metadata][org_id]": ctx.orgId, "subscription_data[metadata][plan]": plan });
  const response = await fetch("https://api.stripe.com/v1/checkout/sessions", { method: "POST", headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/x-www-form-urlencoded" }, body });
  if (!response.ok) {
    const text = await response.text();
    let message = "Stripe could not create a checkout session.";
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) message = `Stripe could not create a checkout session: ${parsed.error.message}`;
    } catch {
      // Keep provider response details out of the client when Stripe returns non-JSON data.
    }
    throw new Error(message);
  }
  const data = await response.json() as { id?: string; url?: string };
  if (!data.id || !data.url) throw new Error("Stripe returned an incomplete checkout session.");
  await forTenant(tenantDatabase(ctx, bindings), "write", (client, orgId) => client.query(
    "INSERT INTO billing.checkout_sessions (org_id, session_id, plan) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [orgId, data.id, plan]));
  return checkoutOutput.parse({ plan, checkout_url: data.url });
}

export { limits };

function hex(bytes: ArrayBuffer) {
  return [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
}

export async function verifyStripeSignature(payload: string, signature: string, secret: string) {
  const parts = Object.fromEntries(signature.split(",").map(part => part.split("=", 2))) as Record<string, string | undefined>;
  if (!parts.t || !parts.v1 || !/^\d+$/.test(parts.t)) return false;
  if (Math.abs(Date.now() / 1000 - Number(parts.t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${parts.t}.${payload}`)));
  return expected === parts.v1;
}

export async function applyStripeWebhook(payload: string, signature: string, bindings: Env) {
  if (!bindings.STRIPE_WEBHOOK_SECRET || !await verifyStripeSignature(payload, signature, bindings.STRIPE_WEBHOOK_SECRET)) {
    return { ok: false as const, status: 400, message: "Invalid Stripe signature." };
  }
  const event = JSON.parse(payload) as { id?: string; type?: string; data?: { object?: Record<string, unknown> } };
  if (!event.id || !event.type) return { ok: false as const, status: 400, message: "Invalid Stripe event." };
  const object = event.data?.object ?? {};
  const metadata = (object.metadata ?? {}) as Record<string, unknown>;
  const orgId = typeof metadata.org_id === "string" ? metadata.org_id : undefined;
  if (!orgId) return { ok: true as const, status: 200, message: "Ignored event without a company." };
  const routeRow = await bindings.AUTH_DB.prepare("SELECT tier, database_binding FROM tenants WHERE org_id = ?").bind(orgId).first<{ tier: string; database_binding: string }>();
  const route: TenantRoute | null = routeRow?.tier === "shared" && routeRow.database_binding === "HYPERDRIVE"
    ? { tier: "shared", databaseBinding: "HYPERDRIVE" } : routeRow?.tier === "enterprise" && routeRow.database_binding === "HYPERDRIVE_ENTERPRISE"
      ? { tier: "enterprise", databaseBinding: "HYPERDRIVE_ENTERPRISE" } : null;
  if (!route) return { ok: false as const, status: 404, message: "Company route not found." };
  const context = { orgId, userId: "stripe-webhook", role: "admin" as const, ...route };
  await forTenant(tenantDatabase(context, bindings), "write", async (client) => {
    const inserted = await client.query("INSERT INTO billing.processed_webhook_events (org_id, event_id, event_type) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING event_id", [orgId, event.id, event.type]);
    if (!inserted.rowCount) return;
    if (event.type === "checkout.session.completed") {
      const plan = metadata.plan === "team" ? "team" : metadata.plan === "pro" ? "pro" : "free";
      await client.query(`INSERT INTO billing.company_plans (org_id, plan, status, stripe_customer_id, stripe_subscription_id)
        VALUES ($1, $2, 'active', $3, $4) ON CONFLICT (org_id) DO UPDATE SET plan = EXCLUDED.plan, status = 'active', stripe_customer_id = EXCLUDED.stripe_customer_id, stripe_subscription_id = EXCLUDED.stripe_subscription_id, updated_at = now()`,
        [orgId, plan, typeof object.customer === "string" ? object.customer : null, typeof object.subscription === "string" ? object.subscription : null]);
    } else if (event.type === "customer.subscription.deleted") {
      await client.query("UPDATE billing.company_plans SET status = 'canceled', updated_at = now() WHERE org_id = $1", [orgId]);
    }
  });
  return { ok: true as const, status: 200, message: "Stripe event processed." };
}

