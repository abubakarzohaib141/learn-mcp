import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { z } from "zod";
import { forTenant } from "./database";
import { lookupTenantRoute, resolveTenant, type TenantContext, type TenantEnvelope } from "./tenant";
import { tenantDatabase } from "./tenant-router";

export const reportInput = z.strictObject({ year: z.number().int().min(1900).max(9998) });
export const reportId = z.strictObject({ run_id: z.uuid() });
export const reportStarted = z.object({ run_id: z.uuid() });
const totals = z.record(z.string(), z.number());
const summarySchema = z.object({
  currency: z.literal("USD"), revenue_cents: z.number(), orders: z.number(),
  by_month: totals, by_product: totals, by_customer: totals
});
export const reportStatus = z.object({
  status: z.string(), year: z.number(), reason: z.string().nullable(),
  summary: summarySchema.nullable()
});
type ReportParams = TenantEnvelope & { year: number; firstYear: number };
type Summary = z.infer<typeof summarySchema>;

export async function startReport(ctx: TenantContext, env: Env, year: number, firstYear = year) {
  const runId = crypto.randomUUID();
  await forTenant(tenantDatabase(ctx, env), "write", async (client, org) => {
    await client.query("INSERT INTO sales.reports (org_id, run_id, user_id, report_year, first_year) VALUES ($1,$2,$3,$4,$5)",
      [org, runId, ctx.userId, year, firstYear]);
  });
  const params = { orgId: ctx.orgId, userId: ctx.userId, requestId: runId, year, firstYear };
  await createReportRun(env, params);
  return { run_id: runId };
}

async function createReportRun(env: Env, params: ReportParams) {
  await env.SALES_REPORT.create({ id: params.requestId, params });
}

export async function readReport(ctx: TenantContext, env: Env, runId: string) {
  return forTenant(tenantDatabase(ctx, env), "read", async (client, org) => {
    const { rows } = await client.query<z.infer<typeof reportStatus> & { first_year: number; created_at: Date; updated_at: Date }>(
      "SELECT status, report_year AS year, coalesce(first_year,report_year) AS first_year, reason, summary, created_at, updated_at FROM sales.reports WHERE org_id=$1 AND run_id=$2 AND user_id=$3",
      [org, runId, ctx.userId]);
    const row = rows[0];
    return row ? { ...row, summary: row.status === "published" ? row.summary : null } : undefined;
  });
}

export async function approveReport(ctx: TenantContext, env: Env, runId: string) {
  const actor = await resolveTenant(ctx.userId, ctx.orgId);
  if (actor?.role !== "admin") return;
  const waiting = await forTenant(tenantDatabase(actor, env), "read", async (client, org) =>
    (await client.query("SELECT 1 FROM sales.reports WHERE org_id=$1 AND run_id=$2 AND status='awaiting_approval'", [org, runId])).rowCount);
  if (!waiting || (await resolveTenant(actor.userId, actor.orgId))?.role !== "admin") return;
  const workflow = await env.SALES_REPORT.get(runId);
  await workflow.sendEvent({ type: "report-approval", payload: { approver: actor.userId } });
  return { approved: true as const };
}

export async function mayPublish(orgId: string, starter: string, approver: string, resolve = resolveTenant) {
  const [startAuthority, approvalAuthority] = await Promise.all([resolve(starter, orgId), resolve(approver, orgId)]);
  return startAuthority !== null && approvalAuthority?.role === "admin";
}

export class SalesReport extends WorkflowEntrypoint<Env, ReportParams> {
  async run(event: WorkflowEvent<ReportParams>, step: WorkflowStep) {
    const { orgId, userId, requestId, year, firstYear } = event.payload;
    async function update(bindings: Env, status: string, reason: string | null = null, summary: Summary | null = null, requiredStatus?: string) {
      const route = await lookupTenantRoute(orgId);
      if (!route) throw new Error("Report tenant route is unavailable.");
      await forTenant(tenantDatabase({ orgId, ...route }, bindings), "write", async (client, org) => {
        await client.query(`UPDATE sales.reports SET status=$4, reason=$5, summary=coalesce($6,summary), updated_at=now()
          WHERE org_id=$1 AND run_id=$2 AND user_id=$3 AND status<>'cancelled' AND ($7::text IS NULL OR status=$7)`,
          [org, requestId, userId, status, reason, summary, requiredStatus ?? null]);
      });
    }
    if (firstYear < year) {
      await step.do("record range confirmation needed", () => update(this.env, "input_required", null, null, "queued"));
      let decision: { accepted: boolean };
      try {
        decision = (await step.waitForEvent<{ accepted: boolean }>("confirm reporting range", {
          type: "report-range-confirmation", timeout: "15 minutes"
        })).payload;
      } catch {
        await step.do("expire range confirmation", async () => {
          const owner = await resolveTenant(userId, orgId);
          await update(this.env, "cancelled", owner ? "Range confirmation expired." : "The report owner lost company access.",
            null, "input_required");
        });
        return;
      }
      if (!decision.accepted || !await resolveTenant(userId, orgId)) {
        await step.do("cancel unconfirmed range", () => update(this.env, "cancelled", "Range was declined or the owner lost access."));
        return;
      }
    }
    const cutoff = await step.do("start report", async () => {
      const actor = await resolveTenant(userId, orgId);
      if (!actor) return null;
      await update(this.env, "collecting");
      return forTenant(tenantDatabase(actor, this.env), "read", async (client, org) =>
        (await client.query<{ last: number }>("SELECT coalesce(max(order_id),0)::int AS last FROM sales.orders WHERE org_id=$1", [org])).rows[0].last);
    });
    if (cutoff === null) {
      await step.do("record removed owner", () => update(this.env, "refused", "The report owner no longer has company access."));
      return;
    }
    const summary: Summary = { currency: "USD", revenue_cents: 0, orders: 0, by_month: {}, by_product: {}, by_customer: {} };
    let cursor = 0;
    for (let page = 0; cursor < cutoff; page++) {
      const after = cursor;
      const batch = await step.do(`read orders page ${page + 1}`, async () => {
        const actor = await resolveTenant(userId, orgId);
        if (!actor) return null;
        return forTenant(tenantDatabase(actor, this.env), "read", async (client, org) => (await client.query<{
          order_id: number; customer_id: number; product_id: number | null; month: string; cents: string;
        }>(`
          WITH page AS (
            SELECT order_id, customer_id, sold_on FROM sales.orders
            WHERE org_id=$1 AND order_id > $2 AND order_id <= $3
              AND sold_on >= make_date($5,1,1) AND sold_on < make_date($4+1,1,1)
            ORDER BY order_id LIMIT 100
          )
          SELECT p.order_id, p.customer_id, i.product_id, to_char(p.sold_on,'YYYY-MM') AS month,
                 coalesce(sum(i.quantity*i.unit_price*100),0)::bigint::text AS cents
          FROM page p LEFT JOIN sales.order_items i ON i.org_id=$1 AND i.order_id=p.order_id
          GROUP BY p.order_id, p.customer_id, p.sold_on, i.product_id ORDER BY p.order_id
        `, [org, after, cutoff, year, firstYear])).rows);
      });
      if (!batch) {
        await step.do("refuse removed owner", () => update(this.env, "refused", "The report owner no longer has company access."));
        return;
      }
      if (!batch.length) break;
      for (const row of batch) {
        if (row.order_id > cursor) summary.orders++;
        cursor = row.order_id;
        const cents = Number(row.cents);
        summary.revenue_cents += cents;
        summary.by_month[row.month] = (summary.by_month[row.month] ?? 0) + cents;
        summary.by_customer[row.customer_id] = (summary.by_customer[row.customer_id] ?? 0) + cents;
        if (row.product_id !== null) summary.by_product[row.product_id] = (summary.by_product[row.product_id] ?? 0) + cents;
      }
    }
    const saved = await step.do("save report for approval", async () => {
      if (!await resolveTenant(userId, orgId)) {
        await update(this.env, "refused", "The report owner no longer has company access.");
        return false;
      }
      await update(this.env, "awaiting_approval", null, summary, "collecting");
      return true;
    });
    if (!saved) return;
    let approval: { approver: string };
    try {
      approval = (await step.waitForEvent<{ approver: string }>("await report approval", {
        type: "report-approval", timeout: "24 hours"
      })).payload;
    } catch {
      await step.do("expire approval", () => update(this.env, "expired", "No approval arrived within 24 hours.", null, "awaiting_approval"));
      return;
    }
    await step.do("publish report", async () => {
      if (!await mayPublish(orgId, userId, approval.approver)) {
        await update(this.env, "refused", "The report owner or approver lost permission.", null, "awaiting_approval");
        return;
      }
      await update(this.env, "published", null, null, "awaiting_approval");
    });
  }
}

