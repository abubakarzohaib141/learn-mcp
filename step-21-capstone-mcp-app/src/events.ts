import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { forTenant } from "./database";
import { lookupTenantRoute, type TenantContext, type TenantEnvelope } from "./tenant";
import { tenantDatabase } from "./tenant-router";

const names = z.enum(["order.created", "sales.threshold_reached"]);
const orderData = z.object({ order_id: z.number().int(), sold_on: z.iso.date() });
const thresholdData = z.object({ month: z.string(), total_usd: z.string(), threshold_usd: z.string() });
const eventSchema = z.object({
  eventId: z.uuid(), name: names, timestamp: z.iso.datetime(), cursor: z.string(),
  data: z.union([orderData, thresholdData])
});
export const recentEvents = z.object({ events: z.array(eventSchema) });
type EventName = z.infer<typeof names>;
type Envelope = TenantEnvelope & { eventId: string };
const queuedEvent = z.strictObject({
  orgId: z.string().min(1).max(128), userId: z.string().min(1).max(128), requestId: z.uuid(), eventId: z.uuid()
});

export async function dispatchEvents(env: Env) {
  // Cron acts as a delivery service and reads only committed outbox envelopes.
  for (let after = ""; ;) {
    const { results } = await env.AUTH_DB.prepare("SELECT org_id FROM tenants WHERE org_id > ? ORDER BY org_id LIMIT 25")
      .bind(after).all<{ org_id: string }>();
    if (!results.length) return;
    for (const { org_id } of results) {
      try {
        const route = await lookupTenantRoute(org_id);
        if (!route) continue;
        const db = tenantDatabase({ orgId: org_id, ...route }, env);
        const messages = await forTenant(db, "read", async (client, org) =>
          (await client.query<Envelope>(`SELECT org_id AS "orgId", user_id AS "userId", request_id AS "requestId", event_id AS "eventId"
            FROM sales.event_outbox WHERE org_id=$1 AND delivered_sequence IS NULL ORDER BY created_at,event_id LIMIT 50`, [org])).rows);
        if (messages.length) await env.STOCKROOM_EVENTS.sendBatch(messages.map(body => ({ body })));
      } catch {
        console.error("Stockroom event delivery will be retried by the next scheduled scan.");
      }
    }
    after = results[results.length - 1].org_id;
  }
}

export async function deliverEvents(batch: MessageBatch<unknown>, env: Env) {
  for (const message of batch.messages) {
    const parsed = queuedEvent.safeParse(message.body);
    if (!parsed.success) { message.ack(); continue; }
    const { orgId, userId, requestId, eventId } = parsed.data;
    try {
      const route = await lookupTenantRoute(orgId);
      if (!route) throw new Error("Event route is missing.");
      await forTenant(tenantDatabase({ orgId, ...route }, env), "write", async (client, org) => {
        // Serialize sequence allocation so polling cannot skip events committed out of order.
        await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,15))", [org]);
        await client.query(`UPDATE sales.event_outbox SET delivered_sequence=(
          SELECT coalesce(max(delivered_sequence),0)+1 FROM sales.event_outbox WHERE org_id=$1)
          WHERE org_id=$1 AND event_id=$2 AND user_id=$3 AND request_id=$4 AND delivered_sequence IS NULL`,
          [org, eventId, userId, requestId]);
      });
      message.ack();
    } catch {
      message.retry();
    }
  }
}

export async function listEvents(ctx: TenantContext, env: Env, poll?: { name: EventName; cursor?: string | null }) {
  return forTenant(tenantDatabase(ctx, env), "read", async (client, org) => {
    if (poll && !poll.cursor) {
      const { rows: [row] } = await client.query<{ cursor: string }>(`SELECT coalesce(max(delivered_sequence),0)::text AS cursor
        FROM sales.event_outbox WHERE org_id=$1`, [org]);
      return { events: [], cursor: row.cursor, hasMore: false, nextPollMs: 5000 };
    }
    const { rows } = await client.query(`SELECT event_id AS "eventId", event_name AS name, data,
      created_at AS timestamp, delivered_sequence::text AS cursor FROM sales.event_outbox
      WHERE org_id=$1 AND delivered_sequence IS NOT NULL AND ($2::text IS NULL OR event_name=$2)
        AND ($3::bigint IS NULL OR delivered_sequence>$3)
      ORDER BY delivered_sequence ${poll ? "ASC" : "DESC"} LIMIT 21`, [org, poll?.name ?? null, poll?.cursor ?? null]);
    const events = rows.slice(0, 20).map(row => eventSchema.parse({ ...row, timestamp: row.timestamp.toISOString() }));
    return { events, cursor: events.at(-1)?.cursor ?? poll?.cursor ?? "0", hasMore: rows.length > 20, nextPollMs: 5000 };
  });
}

export function registerEvents(server: McpServer, ctx: TenantContext, env: Env) {
  server.server.registerCapabilities({ extensions: { "io.modelcontextprotocol/events": {} } });
  server.server.setRequestHandler("events/list", { params: z.object({}) }, () => ({
    events: names.options.map(name => ({
      name, description: name === "order.created" ? "An order was saved." : "Monthly revenue crossed the company threshold.",
      inputSchema: { type: "object", properties: {} },
      payloadSchema: z.toJSONSchema(name === "order.created" ? orderData : thresholdData),
      delivery: ["poll"]
    }))
  }));
  server.server.setRequestHandler("events/poll", { params: z.object({
    name: names, arguments: z.strictObject({}).optional(), cursor: z.string().regex(/^\d{1,18}$/).nullish()
  }) }, params => listEvents(ctx, env, params));
}

