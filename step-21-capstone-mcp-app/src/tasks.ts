import { type McpServer, ProtocolError, ProtocolErrorCode } from "@modelcontextprotocol/server";
import { z } from "zod";
import { forTenant } from "./database";
import { readReport } from "./reports";
import { resolveTenant, type TenantContext } from "./tenant";
import { tenantDatabase } from "./tenant-router";

export const taskExtension = "io.modelcontextprotocol/tasks";
const taskId = z.object({ taskId: z.uuid() });
const updates = taskId.extend({ inputResponses: z.object({
  "report-range": z.object({ action: z.enum(["accept", "decline", "cancel"]),
    content: z.object({ confirmed: z.boolean() }).optional() }).optional()
}) });
type Report = NonNullable<Awaited<ReturnType<typeof readReport>>>;

export function taskView(id: string, report: Report) {
  const base = { taskId: id, createdAt: report.created_at.toISOString(), lastUpdatedAt: report.updated_at.toISOString(),
    ttlMs: null, pollIntervalMs: 5000, statusMessage: report.reason ?? report.status };
  if (report.status === "input_required") return { ...base, status: "input_required", inputRequests: {
    "report-range": { method: "elicitation/create", params: {
      mode: "form", message: `Generate a report covering ${report.first_year}–${report.year}?`,
      requestedSchema: { type: "object", properties: { confirmed: { type: "boolean", title: "Generate report" } }, required: ["confirmed"] }
    } }
  } };
  if (report.status === "published") return { ...base, status: "completed",
    result: { content: [{ type: "text", text: "Sales report published." }], structuredContent: { summary: report.summary } } };
  if (["cancelled", "refused", "expired"].includes(report.status)) return { ...base, status: "cancelled" };
  if (report.status === "failed") return { ...base, status: "failed", error: { code: -32603, message: "Report Workflow failed." } };
  return { ...base, status: "working" };
}

export function registerReportTasks(server: McpServer, context: TenantContext, env: Env) {
  server.server.registerCapabilities({ extensions: { [taskExtension]: {} } });
  const notFound = () => new ProtocolError(ProtocolErrorCode.InvalidParams, "Report task not found.");
  async function owned(id: string) {
    const current = await resolveTenant(context.userId, context.orgId);
    if (!current) throw notFound();
    const row = await readReport(current, env, id);
    if (!row) throw notFound();
    return { current, row };
  }
  server.server.setRequestHandler("tasks/get", { params: taskId }, async ({ taskId: id }) => {
    const { row } = await owned(id);
    const instance = await env.SALES_REPORT.get(id);
    const execution = await instance.status();
    if (execution.status === "errored" && taskView(id, row).status === "working") row.status = "failed";
    return taskView(id, row);
  });
  server.server.setRequestHandler("tasks/update", { params: updates }, async ({ taskId: id, inputResponses }) => {
    const { row } = await owned(id);
    const response = inputResponses["report-range"];
    if (row.status !== "input_required" || !response) return {};
    const instance = await env.SALES_REPORT.get(id);
    await instance.sendEvent({ type: "report-range-confirmation",
      payload: { accepted: response.action === "accept" && response.content?.confirmed === true } });
    return {};
  });
  server.server.setRequestHandler("tasks/cancel", { params: taskId }, async ({ taskId: id }) => {
    const { current, row } = await owned(id);
    if (["published", "refused", "expired", "failed"].includes(row.status)) return {};
    const instance = await env.SALES_REPORT.get(id);
    await forTenant(tenantDatabase(current, env), "write", async (client, org) => {
      const result = await client.query(`UPDATE sales.reports SET status='cancelled', reason='Cancelled by the owner.', updated_at=now()
        WHERE org_id=$1 AND run_id=$2 AND user_id=$3 AND status NOT IN ('published','refused','expired','failed')`,
        [org, id, current.userId]);
      if (result.rowCount) await instance.terminate();
    });
    return {};
  });
}

