import { createHash } from "node:crypto";
import { z } from "zod";
import { forTenant } from "./database";
import { createOrder, createOrderInput, OrderInputError } from "./orders";
import { lookupTenantRoute, resolveTenant, type TenantContext, type TenantEnvelope } from "./tenant";
import { tenantDatabase } from "./tenant-router";

const header = "customer_id,sold_on,product_id,quantity";
export const importInput = z.strictObject({ request_id: z.uuid(), csv: z.string().min(1).max(24000) });
export const importId = z.strictObject({ import_id: z.uuid() });
export class ImportInputError extends Error {}
type ImportMessage = TenantEnvelope & { rows: number[] };
const messageShape = z.strictObject({
  orgId: z.string().min(1).max(128), userId: z.string().min(1).max(128),
  requestId: z.uuid(), rows: z.array(z.number().int().min(1).max(500)).min(1).max(50)
});

export function splitCsv(csv: string) {
  const [fields, ...rows] = csv.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  if (fields !== header) throw new ImportInputError(`Expected CSV header ${header}.`);
  if (!rows.length || rows.length > 500) throw new ImportInputError("Provide 1–500 CSV data rows.");
  return rows;
}

export function parseRow(row: string, request_id: string) {
  const cells = row.split(",").map(value => value.trim());
  const [customer, sold_on, product, count] = cells;
  if (cells.length !== 4 || ![customer, product, count].every(value => /^\d+$/.test(value))) return undefined;
  const result = createOrderInput.safeParse({
    customer_id: Number(customer), sold_on, request_id,
    items: [{ product_id: Number(product), quantity: Number(count) }]
  });
  return result.success ? result.data : undefined;
}

type ImportBindings = Pick<Env, "HYPERDRIVE" | "HYPERDRIVE_ENTERPRISE"> & {
  ORDER_IMPORTS: { sendBatch(messages: Iterable<{ body: ImportMessage }>): Promise<unknown> };
};

export async function queueImport(ctx: TenantContext, env: ImportBindings, input: z.infer<typeof importInput>) {
  const rows = splitCsv(input.csv);
  const hash = createHash("sha256").update(input.csv).digest("hex");
  const remaining = await forTenant(tenantDatabase(ctx, env), "write", async (client, org) => {
    const inserted = await client.query(`
      INSERT INTO sales.imports VALUES ($1, $2, $3, $4)
      ON CONFLICT (org_id, import_id) DO NOTHING RETURNING import_id
    `, [org, input.request_id, ctx.userId, hash]);
    if (inserted.rowCount) {
      const ids = rows.map(() => crypto.randomUUID());
      await client.query(`
        INSERT INTO sales.import_rows (org_id, import_id, row_no, cells, order_request_id)
        SELECT $1, $2, n, cells, request_id FROM unnest($3::text[], $4::uuid[]) WITH ORDINALITY AS r(cells, request_id, n)
      `, [org, input.request_id, rows, ids]);
    }
    const owner = await client.query(`
      SELECT 1 FROM sales.imports WHERE org_id=$1 AND import_id=$2 AND user_id=$3 AND input_hash=$4
    `, [org, input.request_id, ctx.userId, hash]);
    if (!owner.rowCount) throw new ImportInputError("This import ID is unavailable. Use the same CSV when retrying.");
    return (await client.query<{ row_no: number }>(`
      SELECT row_no FROM sales.import_rows WHERE org_id=$1 AND import_id=$2 AND status='pending' ORDER BY row_no
    `, [org, input.request_id])).rows.map(row => row.row_no);
  });
  const messages: { body: ImportMessage }[] = [];
  for (let i = 0; i < remaining.length; i += 50) {
    messages.push({ body: { orgId: ctx.orgId, userId: ctx.userId, requestId: input.request_id, rows: remaining.slice(i, i + 50) } });
  }
  if (messages.length) await env.ORDER_IMPORTS.sendBatch(messages);
  return { import_id: input.request_id, total_rows: rows.length };
}

export async function importStatus(ctx: TenantContext, env: Env, id: string) {
  return forTenant(tenantDatabase(ctx, env), "read", async (client, org) => {
    const result = await client.query<{ pending: number; done: number; failed: number; refused: number }>(`
      SELECT count(*) FILTER (WHERE r.status='pending')::int AS pending,
        count(*) FILTER (WHERE r.status='done')::int AS done,
        count(*) FILTER (WHERE r.status='failed')::int AS failed,
        count(*) FILTER (WHERE r.status='refused')::int AS refused
      FROM sales.imports i JOIN sales.import_rows r USING (org_id, import_id)
      WHERE i.org_id=$1 AND i.import_id=$2 AND i.user_id=$3 GROUP BY i.import_id
    `, [org, id, ctx.userId]);
    if (!result.rows[0]) return;
    const counts = result.rows[0];
    const { rows: problems } = await client.query<{ row_no: number; reason: string }>(`
      SELECT r.row_no, r.reason FROM sales.imports i JOIN sales.import_rows r USING (org_id, import_id)
      WHERE i.org_id=$1 AND i.import_id=$2 AND i.user_id=$3 AND r.reason IS NOT NULL ORDER BY r.row_no LIMIT 10
    `, [org, id, ctx.userId]);
    return { ...counts, finished: counts.pending === 0, problems };
  });
}

async function processMessage(message: ImportMessage, env: Env, deadLetter: boolean) {
  const route = await lookupTenantRoute(message.orgId);
  if (!route) throw new Error("Import tenant could not be routed.");
  const db = tenantDatabase({ ...route, orgId: message.orgId }, env);
  for (const rowNo of message.rows) {
    await forTenant(db, "write", async (client, org) => {
      const key = [org, message.requestId, message.userId, rowNo];
      const { rows: [row] } = await client.query<{ cells: string; order_request_id: string }>(`
        SELECT r.cells, r.order_request_id FROM sales.imports i JOIN sales.import_rows r USING (org_id, import_id)
        WHERE i.org_id=$1 AND i.import_id=$2 AND i.user_id=$3 AND r.row_no=$4 AND r.status='pending'
        FOR UPDATE OF r
      `, key);
      if (!row) return;
      let status = "done";
      let reason: string | null = null;
      const actor = await resolveTenant(message.userId, org);
      if (actor?.role !== "admin" || actor.databaseBinding !== route.databaseBinding) {
        status = "refused";
        reason = "The author is no longer an authorized import admin on this route.";
      } else if (deadLetter) {
        status = "failed";
        reason = "Import processing exhausted its retries.";
      } else {
        const order = parseRow(row.cells, row.order_request_id);
        if (!order) {
          status = "failed";
          reason = "Invalid customer ID, date, product ID, or quantity.";
        } else {
          await client.query("SAVEPOINT import_order");
          try {
            await createOrder(client, org, order, actor.userId);
          } catch (error) {
            if (!(error instanceof OrderInputError)) throw error;
            await client.query("ROLLBACK TO SAVEPOINT import_order");
            status = "failed";
            reason = error.message;
          }
          await client.query("RELEASE SAVEPOINT import_order");
        }
      }
      await client.query(`
        UPDATE sales.import_rows SET status=$4, reason=$5
        WHERE org_id=$1 AND import_id=$2 AND row_no=$3
      `, [org, message.requestId, rowNo, status, reason]);
    });
  }
}

export async function consumeImports(batch: MessageBatch<unknown>, env: Env) {
  const deadLetter = batch.queue === "learn-mcp-step-21-order-imports-dlq";
  for (const message of batch.messages) {
    const parsed = messageShape.safeParse(message.body);
    if (!parsed.success) { message.ack(); continue; }
    try {
      await processMessage(parsed.data, env, deadLetter);
      message.ack();
    } catch {
      message.retry();
    }
  }
}

