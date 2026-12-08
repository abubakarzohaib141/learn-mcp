import type { Client } from "pg";
import type { TenantEnvelope } from "./tenant-envelope";
type EventName = "order.created" | "sales.threshold_reached";

// Called before committing the new order. Duplicate order requests return before this entry point.
export async function recordOrderEvents(client: Client, envelope: TenantEnvelope, order: { order_id: number; sold_on: string }) {
  async function insert(name: EventName, data: object) {
    await client.query(`INSERT INTO sales.event_outbox (org_id,event_id,user_id,request_id,event_name,data)
      VALUES ($1,$2,$3,$4,$5,$6)`,
      [envelope.orgId, crypto.randomUUID(), envelope.userId, envelope.requestId, name, data]);
  }
  await insert("order.created", order);
  const { rows: [crossing] } = await client.query<{ month: string; total_usd: string; threshold_usd: string }>(`
    SELECT to_char($2::date,'YYYY-MM') AS month,
           sum(i.quantity*i.unit_price)::text AS total_usd, s.sales_threshold::text AS threshold_usd
    FROM sales.company_settings s
    JOIN sales.orders o ON o.org_id=s.org_id
    JOIN sales.order_items i ON i.org_id=o.org_id AND i.order_id=o.order_id
    WHERE s.org_id=$1 AND s.sales_threshold>0 AND
      o.sold_on >= date_trunc('month',$2::date) AND o.sold_on < date_trunc('month',$2::date) + interval '1 month'
    GROUP BY s.sales_threshold
    HAVING sum(i.quantity*i.unit_price) >= s.sales_threshold AND
      coalesce(sum(i.quantity*i.unit_price) FILTER (WHERE o.order_id<>$3),0) < s.sales_threshold
  `, [envelope.orgId, order.sold_on, order.order_id]);
  if (crossing) await insert("sales.threshold_reached", crossing);
}


