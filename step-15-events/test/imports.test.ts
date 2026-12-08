import { expect, it } from "vitest";
import { env } from "cloudflare:workers";
import { createExecutionContext, createMessageBatch, getQueueResult } from "cloudflare:test";
import { consumeImports, importStatus, parseRow, queueImport, splitCsv } from "../src/imports";
import { forTenant } from "../src/database";
import { tenantDatabase } from "../src/tenant-router";
import { deliverEvents, listEvents } from "../src/events";
import type { TenantContext } from "../src/tenant";

it("accepts the expected CSV and rejects an unknown header or excessive row count", () => {
  const header = "customer_id,sold_on,product_id,quantity";
  expect(splitCsv(header + "\r\n1,2027-04-01,1,2")).toEqual(["1,2027-04-01,1,2"]);
  expect(() => splitCsv("company_id,quantity\nother,2")).toThrow("Expected CSV header");
  expect(() => splitCsv(header + "\n1,2027-04-01,1,2".repeat(501))).toThrow("1–500");
});

it("validates each row independently", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  expect(parseRow("1,2027-04-01,1,2", id)).toMatchObject({ customer_id: 1, items: [{ product_id: 1, quantity: 2 }] });
  expect(parseRow("1,2027-02-31,1,2", id)).toBeUndefined();
  expect(parseRow("1,2027-04-01,1,0", id)).toBeUndefined();
  expect(parseRow("1,2027-04-01,1,2,other", id)).toBeUndefined();
});

it("acknowledges malformed messages and retries batches whose route cannot be loaded", async () => {
  const context = createExecutionContext();
  const timestamp = Date.now();
  const batch = createMessageBatch("learn-mcp-step-15-order-imports", [
    { id: "malformed", timestamp, attempts: 1, body: { rows: [] } },
    { id: "route-failure", timestamp, attempts: 1, body: {
      orgId: crypto.randomUUID(), userId: crypto.randomUUID(), requestId: crypto.randomUUID(), rows: [1]
    } }
  ]);
  await consumeImports(batch, env);
  const result = await getQueueResult(batch, context);
  expect(result.explicitAcks).toContain("malformed");
  expect(result.retryMessages).toContainEqual(expect.objectContaining({ msgId: "route-failure" }));
});

it.skipIf(!(env as Env & { TEST_SALES_POSTGRES?: boolean }).TEST_SALES_POSTGRES)(
  "settles PostgreSQL imports once, isolates their status, and handles dead letters, demotion, and removal mid-import",
  async () => {
    const ctx: TenantContext = {
      orgId: "import-fixture", userId: crypto.randomUUID(), role: "admin",
      tier: "shared", databaseBinding: "HYPERDRIVE"
    };
    const membership = crypto.randomUUID();
    const now = Date.now();
    await env.AUTH_DB.batch([
      env.AUTH_DB.prepare("INSERT INTO user (id, name, email, email_verified, created_at, updated_at) VALUES (?, 'Importer', ?, 1, ?, ?)")
        .bind(ctx.userId, `${ctx.userId}@example.com`, now, now),
      env.AUTH_DB.prepare("INSERT INTO organization (id, name, slug, created_at) VALUES (?, 'Import Fixture', ?, ?)")
        .bind(ctx.orgId, ctx.orgId, now),
      env.AUTH_DB.prepare("INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES (?, ?, ?, 'admin', ?)")
        .bind(membership, ctx.orgId, ctx.userId, now)
    ]);
    const deliveries: unknown[] = [];
    const bindings = {
      HYPERDRIVE: env.HYPERDRIVE,
      HYPERDRIVE_ENTERPRISE: env.HYPERDRIVE_ENTERPRISE,
      ORDER_IMPORTS: { sendBatch: async (batch: Iterable<{ body: unknown }>) => {
        deliveries.push(...Array.from(batch, message => message.body));
      } }
    };
    const csvHeader = "customer_id,sold_on,product_id,quantity";
    const valid = "1,2027-04-11,1,2";
    async function deliver(body: unknown, deadLetter = false) {
      const queueName = "learn-mcp-step-15-order-imports" + (deadLetter ? "-dlq" : "");
      const batch = createMessageBatch(queueName, [{ id: crypto.randomUUID(), body, attempts: 1, timestamp: Date.now() }]);
      await consumeImports(batch, env);
      expect((await getQueueResult(batch, createExecutionContext())).retryMessages).toEqual([]);
    }

    const id = crypto.randomUUID();
    const input = { request_id: id, csv: `${csvHeader}\n${valid}\n999999,2027-04-11,1,1\n1,2027-04-11,1,0` };
    await queueImport(ctx, bindings, input);
    await queueImport(ctx, bindings, input);
    expect(deliveries).toHaveLength(2);
    await Promise.all(deliveries.splice(0).map(body => deliver(body)));
    expect(await importStatus(ctx, env, id)).toMatchObject({ done: 1, failed: 2, pending: 0, finished: true });
    expect(await importStatus({ ...ctx, userId: crypto.randomUUID() }, env, id)).toBeUndefined();
    expect(await importStatus({ ...ctx, orgId: "other-company" }, env, id)).toBeUndefined();

    const outbox = await forTenant(tenantDatabase(ctx, env), "read", async (client, org) =>
      (await client.query<{ eventId: string; userId: string; requestId: string }>(
        'SELECT event_id AS "eventId", user_id AS "userId", request_id AS "requestId" FROM sales.event_outbox WHERE org_id=$1 AND event_name=\'order.created\'',
        [org])).rows);
    expect(outbox).toHaveLength(1);
    expect((await listEvents(ctx, env)).events).toEqual([]);
    const prepared = outbox.map(body => ({ body: { ...body, orgId: ctx.orgId }, attempts: 1, timestamp: Date.now(), id: crypto.randomUUID() }));
    for (const attempt of [1, 2]) {
      const eventBatch = createMessageBatch("learn-mcp-step-15-events", prepared.map(message => ({ ...message, attempts: attempt })));
      await deliverEvents(eventBatch, env);
      expect((await getQueueResult(eventBatch, createExecutionContext())).retryMessages).toEqual([]);
    }
    expect((await listEvents(ctx, env)).events).toHaveLength(1);
    expect((await listEvents({ ...ctx, orgId: "other-company" }, env)).events).toEqual([]);

    const exhausted = crypto.randomUUID();
    await queueImport(ctx, bindings, { request_id: exhausted, csv: `${csvHeader}\n${valid}` });
    await deliver(deliveries.shift(), true);
    expect(await importStatus(ctx, env, exhausted)).toMatchObject({ done: 0, failed: 1, pending: 0, finished: true });

    const refused = crypto.randomUUID();
    await queueImport(ctx, bindings, { request_id: refused, csv: `${csvHeader}\n${valid}` });
    await env.AUTH_DB.prepare("UPDATE member SET role='member' WHERE id=?").bind(membership).run();
    await deliver(deliveries.shift());
    expect(await importStatus(ctx, env, refused)).toMatchObject({ done: 0, refused: 1, pending: 0, finished: true });

    const total = await forTenant(tenantDatabase(ctx, env), "read", async client =>
      (await client.query("SELECT count(*)::int AS count FROM sales.orders WHERE sold_on='2027-04-11'")).rows[0].count);
    expect(total).toBe(1);

    await env.AUTH_DB.prepare("UPDATE member SET role='admin' WHERE id=?").bind(membership).run();
    const removed = crypto.randomUUID();
    const repeatedRows = "\n1,2027-04-12,1,1".repeat(51);
    await queueImport(ctx, bindings, { request_id: removed, csv: csvHeader + repeatedRows });
    expect(deliveries).toHaveLength(2);
    await deliver(deliveries.shift());
    await env.AUTH_DB.prepare("DELETE FROM member WHERE id=?").bind(membership).run();
    await deliver(deliveries.shift());
    expect(await importStatus(ctx, env, removed)).toMatchObject({ done: 50, refused: 1, pending: 0, finished: true });
  }, 30_000
);
