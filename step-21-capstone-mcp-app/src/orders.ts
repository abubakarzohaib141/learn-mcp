import { recordOrderEvents } from "./order-events";
import { createHash } from "node:crypto";
import type pg from "pg";
import { z } from "zod";
import { answerQuestion, businessInput, rowSchema } from "./sales.ts";

const id = z.number().int().min(1).max(2147483647);
const date = z.iso.date().refine(value => !value.startsWith("0000"));
const money = z.string().regex(/^\d+\.\d{2}$/);
const cursorShape = z.tuple([date, id]);

export const listOrdersInput = z.strictObject({
  from: date.optional().describe("First date to include (YYYY-MM-DD)."),
  through: date.optional().describe("Last date to include (YYYY-MM-DD)."),
  customer_id: id.optional(),
  product_id: id.optional(),
  limit: z.number().int().min(1).max(25).default(10),
  cursor: z.string().min(1).max(128).regex(/^[A-Za-z0-9_-]+$/).optional()
}).refine(value => !value.from || !value.through || value.from <= value.through, {
  message: "from must be on or before through."
});

export const listOrdersOutput = z.object({
  currency: z.literal("USD"),
  orders: z.array(z.object({
    order_id: id,
    sold_on: date,
    customer_id: id,
    customer_name: z.string(),
    line_count: z.number().int().nonnegative(),
    total: money
  })),
  next_cursor: z.string().nullable()
});

export const salesSummaryInput = z.strictObject({
  group_by: z.enum(["month", "product", "customer"]),
  month: businessInput.shape.month,
  limit: businessInput.shape.limit
});
export const salesSummaryOutput = z.object({
  group_by: salesSummaryInput.shape.group_by,
  month: businessInput.shape.month.nullable(),
  currency: z.literal("USD"),
  rows: z.array(rowSchema)
});

export const createOrderInput = z.object({
  customer_id: id,
  sold_on: date,
  request_id: z.string().uuid().describe("Generate a UUID for this order and reuse it when retrying the same order."),
  items: z.array(z.object({
    product_id: id,
    quantity: z.number().int().min(1).max(10000)
  }).strict()).min(1).max(25)
}).strict().refine(value => new Set(value.items.map(item => item.product_id)).size === value.items.length, {
  message: "List each product once with its total quantity."
});

const receipt = z.object({ order_id: id, sold_on: date, customer_id: id, total: money });
export const createOrderOutput = receipt.extend({
  currency: z.literal("USD"),
  request_id: z.string().uuid(),
  reused: z.boolean()
});

export class OrderInputError extends Error {}

export async function listOrders(client: pg.Client, orgId: string, input: z.infer<typeof listOrdersInput>) {
  let boundary: z.infer<typeof cursorShape> | undefined;
  if (input.cursor) {
    try {
      boundary = cursorShape.parse(JSON.parse(Buffer.from(input.cursor, "base64url").toString("utf8")));
    } catch {
      throw new OrderInputError("The page cursor is invalid. Start again without a cursor.");
    }
  }

  const { rows } = await client.query(`
    WITH page AS (
      SELECT o.org_id, o.order_id, o.sold_on, o.customer_id
      FROM sales.orders o
      WHERE o.org_id = $1
        AND ($2::date IS NULL OR o.sold_on >= $2)
        AND ($3::date IS NULL OR o.sold_on <= $3)
        AND ($4::int IS NULL OR o.customer_id = $4)
        AND ($5::int IS NULL OR EXISTS (
          SELECT 1 FROM sales.order_items product_match
          WHERE product_match.org_id = $1 AND product_match.order_id = o.order_id
            AND product_match.product_id = $5
        ))
        AND ($6::date IS NULL OR (o.sold_on, o.order_id) < ($6, $7::int))
      ORDER BY o.sold_on DESC, o.order_id DESC
      LIMIT $8
    )
    SELECT p.order_id, p.sold_on::text AS sold_on, p.customer_id, c.name AS customer_name,
           count(i.line_no)::int AS line_count,
           coalesce(sum(i.quantity * i.unit_price), 0)::numeric(20,2) AS total
    FROM page p
    JOIN sales.customers c USING (org_id, customer_id)
    LEFT JOIN sales.order_items i USING (org_id, order_id)
    GROUP BY p.order_id, p.sold_on, p.customer_id, c.name
    ORDER BY p.sold_on DESC, p.order_id DESC
  `, [
    orgId, input.from ?? null, input.through ?? null, input.customer_id ?? null,
    input.product_id ?? null, boundary?.[0] ?? null, boundary?.[1] ?? null, input.limit + 1
  ]);

  const orders = rows.slice(0, input.limit);
  const last = orders.at(-1);
  const next = rows.length > input.limit && last
    ? Buffer.from(JSON.stringify([last.sold_on, last.order_id])).toString("base64url")
    : null;
  return listOrdersOutput.parse({ currency: "USD", orders, next_cursor: next });
}

const summaries = { month: "monthly_revenue", product: "top_products", customer: "best_customers" } as const;

export async function summarizeSales(client: pg.Client, orgId: string, input: z.infer<typeof salesSummaryInput>) {
  const result = await answerQuestion(client, orgId, {
    question: summaries[input.group_by],
    month: input.month,
    limit: input.limit
  });
  return salesSummaryOutput.parse({
    group_by: input.group_by, month: input.month ?? null, currency: result.currency, rows: result.rows
  });
}

async function orderReceipt(client: pg.Client, orgId: string, orderId: number) {
  const { rows: [row] } = await client.query(`
    SELECT o.order_id, o.sold_on::text AS sold_on, o.customer_id,
      sum(i.quantity * i.unit_price) AS total
    FROM sales.orders o
    JOIN sales.order_items i USING (org_id, order_id)
    WHERE o.org_id = $1 AND o.order_id = $2
    GROUP BY o.order_id, o.sold_on, o.customer_id
  `, [orgId, orderId]);
  return receipt.parse(row);
}

export async function createOrder(client: pg.Client, orgId: string, input: z.infer<typeof createOrderInput>, actor: string) {
  const items = [...input.items].sort((a, b) => a.product_id - b.product_id);
  const fingerprint = createHash("sha256").update(JSON.stringify([
    input.customer_id, input.sold_on, items.map(item => [item.product_id, item.quantity])
  ])).digest("hex");

  // Serialize per-company integer allocation and retry checks without locking other companies.
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 6))", [orgId]);
  const { rows: [existing] } = await client.query<{ order_id: number; request_hash: string }>(`
    SELECT order_id, request_hash FROM sales.orders WHERE org_id = $1 AND request_id = $2
  `, [orgId, input.request_id]);
  if (existing) {
    if (existing.request_hash !== fingerprint) {
      throw new OrderInputError("That request ID belongs to a different order. Use a new request ID.");
    }
    return createOrderOutput.parse({
      ...await orderReceipt(client, orgId, existing.order_id),
      currency: "USD", request_id: input.request_id, reused: true
    });
  }

  const missing = "Customer or product not found. Check the IDs and try again.";
  const { rows: [order] } = await client.query<{ order_id: number }>(`
    INSERT INTO sales.orders (org_id, order_id, customer_id, sold_on, request_id, request_hash)
    SELECT $1, (SELECT coalesce(max(order_id), 0) + 1 FROM sales.orders WHERE org_id = $1),
           c.customer_id, $3, $4, $5
    FROM sales.customers c
    WHERE c.org_id = $1 AND c.customer_id = $2
    RETURNING order_id
  `, [orgId, input.customer_id, input.sold_on, input.request_id, fingerprint]);
  if (!order) throw new OrderInputError(missing);

  const lines = await client.query(`
    INSERT INTO sales.order_items (org_id, order_id, line_no, product_id, quantity, unit_price)
    SELECT $1, $2, item.position::int, p.product_id, item.quantity, p.catalog_price
    FROM unnest($3::int[], $4::int[]) WITH ORDINALITY AS item(product_id, quantity, position)
    JOIN sales.products p ON p.org_id = $1 AND p.product_id = item.product_id
  `, [orgId, order.order_id, items.map(item => item.product_id), items.map(item => item.quantity)]);
  if (lines.rowCount !== items.length) throw new OrderInputError(missing);
  await recordOrderEvents(client, { orgId, userId: actor, requestId: input.request_id }, {
    order_id: order.order_id, sold_on: input.sold_on
  });

  return createOrderOutput.parse({
    ...await orderReceipt(client, orgId, order.order_id),
    currency: "USD", request_id: input.request_id, reused: false
  });
}

