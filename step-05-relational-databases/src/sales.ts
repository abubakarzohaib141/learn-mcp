import pg from "pg";
import { z } from "zod";

export const question = z.enum([
  "monthly_revenue", "top_products", "best_customers", "revenue_by_category",
  "revenue_by_city", "monthly_order_count", "average_order_value",
  "units_by_product", "repeat_customers", "largest_orders"
]);

const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).refine(value => !value.startsWith("0000"));
export const businessInput = z.object({
  question,
  month: month.optional().describe("Calendar month as YYYY-MM. Omit for all available dates."),
  limit: z.number().int().min(1).max(24).optional()
});
export const comparisonInput = businessInput.extend({
  question: z.enum(["monthly_revenue", "revenue_by_city"])
});
export const rowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]));
export const businessOutput = z.object({ question, currency: z.literal("USD"), rows: z.array(rowSchema) });
export const comparisonOutput = z.object({
  question: comparisonInput.shape.question,
  currency: z.literal("USD"),
  flat: z.array(rowSchema),
  normalized: z.array(rowSchema),
  conflicts: z.array(z.object({
    customer_id: z.number().int(),
    spreadsheet_cities: z.array(z.string()),
    customer_city: z.string()
  })),
  grouped_rows: z.number().int(),
  explanation: z.string()
});

const normalizedLines = `
  SELECT o.order_id, o.sold_on, c.customer_id, c.name AS customer_name, c.city,
         p.product_id, p.name AS product_name, g.category_id, g.name AS category_name,
         i.quantity, i.quantity * i.unit_price AS amount
  FROM sales.orders o
  JOIN sales.customers c USING (org_id, customer_id)
  JOIN sales.order_items i USING (org_id, order_id)
  JOIN sales.products p USING (org_id, product_id)
  JOIN sales.categories g USING (org_id, category_id)
  WHERE o.org_id = $1
    AND ($2::date IS NULL OR (o.sold_on >= $2 AND o.sold_on < $2 + interval '1 month'))
`;

const flatLines = `
  SELECT f.order_id, f.sold_on, f.city, i.quantity * i.unit_price AS amount
  FROM staging.flat_sales f
  CROSS JOIN LATERAL jsonb_to_recordset(f.items) AS i(quantity integer, unit_price numeric)
  WHERE f.org_id = $1
    AND ($2::date IS NULL OR (f.sold_on >= $2 AND f.sold_on < $2 + interval '1 month'))
`;

// Fixed projections only. Monetary results stay decimal strings via pg's numeric parser.
const questions = {
  monthly_revenue: `SELECT to_char(sold_on, 'YYYY-MM') AS month, sum(amount) AS revenue
    FROM lines GROUP BY 1 ORDER BY 1 DESC`,
  top_products: `SELECT product_id, product_name, sum(amount) AS revenue
    FROM lines GROUP BY 1, 2 ORDER BY revenue DESC, product_id`,
  best_customers: `SELECT customer_id, customer_name, sum(amount) AS revenue
    FROM lines GROUP BY 1, 2 ORDER BY revenue DESC, customer_id`,
  revenue_by_category: `SELECT category_id, category_name, sum(amount) AS revenue
    FROM lines GROUP BY 1, 2 ORDER BY revenue DESC, category_id`,
  revenue_by_city: `SELECT city, sum(amount) AS revenue
    FROM lines GROUP BY 1 ORDER BY revenue DESC, city`,
  monthly_order_count: `SELECT to_char(sold_on, 'YYYY-MM') AS month, count(DISTINCT order_id)::int AS orders
    FROM lines GROUP BY 1 ORDER BY 1 DESC`,
  average_order_value: `SELECT round(sum(amount) / count(DISTINCT order_id), 2) AS average_order_value
    FROM lines HAVING count(*) > 0 ORDER BY 1`,
  units_by_product: `SELECT product_id, product_name, sum(quantity)::text AS units
    FROM lines GROUP BY 1, 2 ORDER BY sum(quantity) DESC, product_id`,
  repeat_customers: `SELECT customer_id, customer_name, count(DISTINCT order_id)::int AS orders
    FROM lines GROUP BY 1, 2 HAVING count(DISTINCT order_id) > 1 ORDER BY orders DESC, customer_id`,
  largest_orders: `SELECT order_id, sold_on::text AS sold_on, sum(amount) AS revenue
    FROM lines GROUP BY order_id, sold_on ORDER BY revenue DESC, order_id`
} satisfies Record<z.infer<typeof question>, string>;

const schemaQuery = `
  SELECT c.relname AS table_name,
         (SELECT jsonb_agg(jsonb_build_object('name', a.attname,
                   'type', format_type(a.atttypid, a.atttypmod),
                   'required', a.attnotnull) ORDER BY a.attnum)
          FROM pg_catalog.pg_attribute a
          WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped) AS columns,
         (SELECT jsonb_agg(pg_get_constraintdef(k.oid) ORDER BY k.conname)
          FROM pg_catalog.pg_constraint k
          WHERE k.conrelid = c.oid AND k.contype IN ('p', 'f', 'u')) AS keys
  FROM pg_catalog.pg_class c
  JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'sales'
    AND c.relname IN ('customers', 'categories', 'products', 'orders', 'order_items')
  ORDER BY c.relname
`;
export const schemaOutput = z.object({ schema: z.literal("sales"), tables: z.array(z.object({
  table_name: z.string(),
  columns: z.array(z.object({ name: z.string(), type: z.string(), required: z.boolean() })),
  keys: z.array(z.string())
})) });

export async function withSalesDatabase<T>(connectionString: string | undefined, run: (client: pg.Client) => Promise<T>) {
  if (!connectionString) throw new Error("The sales database is not configured.");
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 5000, query_timeout: 8000 });
  client.on("error", () => console.error("Step 05 lost its sales database connection."));
  try {
    await client.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } finally {
    await client.end();
  }
}

export async function describeSchema(client: pg.Client) {
  const { rows } = await client.query(schemaQuery);
  return schemaOutput.parse({ schema: "sales", tables: rows });
}

type BusinessInput = z.infer<typeof businessInput>;

function queryAnswer(client: pg.Client, source: string, orgId: string, input: BusinessInput) {
  return client.query(`WITH lines AS (${source}) ${questions[input.question]} LIMIT $3`, [
    orgId, input.month ? `${input.month}-01` : null, input.limit ?? 12
  ]);
}

export async function answerQuestion(client: pg.Client, orgId: string, input: BusinessInput) {
  const { rows } = await queryAnswer(client, normalizedLines, orgId, input);
  return businessOutput.parse({ question: input.question, currency: "USD", rows });
}

export async function compareDesigns(client: pg.Client, orgId: string, input: z.infer<typeof comparisonInput>) {
  const flat = await queryAnswer(client, flatLines, orgId, input);
  const normalized = await queryAnswer(client, normalizedLines, orgId, input);
  const conflicts = await client.query(`
    SELECT f.customer_id, array_agg(DISTINCT f.city ORDER BY f.city) AS spreadsheet_cities,
           c.city AS customer_city
    FROM staging.flat_sales f
    JOIN sales.customers c USING (org_id, customer_id)
    WHERE f.org_id = $1 AND ($2::date IS NULL OR (f.sold_on >= $2 AND f.sold_on < $2 + interval '1 month'))
    GROUP BY f.customer_id, c.city
    HAVING count(DISTINCT f.city) > 1 OR bool_or(f.city <> c.city)
    ORDER BY f.customer_id LIMIT 12
  `, [orgId, input.month ? `${input.month}-01` : null]);
  const grouped = await client.query(`
    SELECT count(*)::int AS count FROM staging.flat_sales f
    WHERE f.org_id = $1 AND jsonb_array_length(f.items) > 1
      AND ($2::date IS NULL OR (f.sold_on >= $2 AND f.sold_on < $2 + interval '1 month'))
  `, [orgId, input.month ? `${input.month}-01` : null]);
  return comparisonOutput.parse({
    question: input.question,
    currency: "USD",
    flat: flat.rows,
    normalized: normalized.rows,
    conflicts: conflicts.rows,
    grouped_rows: grouped.rows[0].count,
    explanation: "The spreadsheet query unpacks every product cell. Revenue by city uses the recorded spreadsheet city in staging and the current customer city in the normalized design."
  });
}
