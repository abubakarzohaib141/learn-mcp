import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { useRef, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { getLowStockCount } from "./inventory-count";
import type { z } from "zod";
import type { createOrderInput, createOrderOutput, listOrdersOutput, salesSummaryOutput } from "../src/orders";

type Orders = z.infer<typeof listOrdersOutput>;
type Summary = z.infer<typeof salesSummaryOutput>;
type DashboardData = { month: string | null; currency: "USD"; orders: Orders["orders"]; revenue: Array<Record<string, string | number | boolean | null>>; next_cursor: string | null };
type Order = z.infer<typeof createOrderInput>;
type Receipt = z.infer<typeof createOrderOutput>;
const usd = new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" });

function OrdersTable({ data }: { data: Orders }) {
  const [highestFirst, setHighestFirst] = useState(false);
  const rows = highestFirst ? [...data.orders].sort((a, b) => Number(b.total) - Number(a.total)) : data.orders;
  return <section aria-labelledby="orders-title">
    <header><h1 id="orders-title">Orders</h1><span>{rows.length} on this page</span></header>
    {rows.length ? <>
      <button type="button" className="quiet" aria-pressed={highestFirst} onClick={() => setHighestFirst(value => !value)}>
        Sort by highest total
      </button>
      <div className="table-scroll" tabIndex={0} aria-label="Order results">
        <table>
          <thead><tr><th scope="col">Order</th><th scope="col">Date</th><th scope="col">Customer</th><th scope="col" className="amount" aria-sort={highestFirst ? "descending" : "none"}>Total</th></tr></thead>
          <tbody>{rows.map(order => <tr key={order.order_id}>
            <td>#{order.order_id}</td><td>{order.sold_on}</td><td>{order.customer_name}</td>
            <td className="amount">{usd.format(Number(order.total))}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </> : <p>No orders matched.</p>}
  </section>;
}

function SalesChart({ data }: { data: Summary }) {
  const [showTable, setShowTable] = useState(false);
  const labels = { month: "month", product: "product_name", customer: "customer_name" } as const;
  const rows = data.rows.map(row => ({
    label: String(row[labels[data.group_by]] ?? ""),
    revenue: Number(row.revenue)
  })).filter(row => row.label && Number.isFinite(row.revenue) && row.revenue >= 0);
  if (data.group_by === "month") rows.sort((a, b) => a.label.localeCompare(b.label));
  const maximum = Math.max(1, ...rows.map(row => row.revenue));
  return <section aria-labelledby="sales-title">
    <header><h1 id="sales-title">Revenue by {data.group_by}</h1><span>USD</span></header>
    {rows.length ? <>
      <button type="button" className="quiet" aria-pressed={showTable} onClick={() => setShowTable(value => !value)}>Show as table</button>
      {showTable ? <table>
        <thead><tr><th scope="col">{data.group_by}</th><th scope="col" className="amount">Revenue</th></tr></thead>
        <tbody>{rows.map((row, i) => <tr key={i}><td>{row.label}</td><td className="amount">{usd.format(row.revenue)}</td></tr>)}</tbody>
      </table> : <ul className="bars">{rows.map((row, i) => <li key={i}>
        <div><span>{row.label}</span><strong>{usd.format(row.revenue)}</strong></div>
        <div className="bar-track" aria-hidden="true"><span style={{ width: `${100 * row.revenue / maximum}%` }} /></div>
      </li>)}</ul>}
    </> : <p>No sales matched.</p>}
  </section>;
}

function Dashboard({ data }: { data: DashboardData }) {
  const revenue = data.revenue.reduce((sum, row) => sum + Number(row.revenue ?? 0), 0);
  return <section aria-labelledby="dashboard-title">
    <header><h1 id="dashboard-title">Sales dashboard{data.month ? ` · ${data.month}` : ""}</h1><span>{data.orders.length} orders</span></header>
    <div className="dashboard-kpis"><article><strong>{usd.format(revenue)}</strong><span>Revenue shown</span></article><article><strong>{data.orders.length}</strong><span>Orders shown</span></article></div>
    <h2>Revenue trend</h2>
    <ul className="bars">{data.revenue.map((row, i) => <li key={i}><div><span>{String(row.month ?? "Period")}</span><strong>{usd.format(Number(row.revenue ?? 0))}</strong></div></li>)}</ul>
    <h2>Recent orders</h2><OrdersTable data={{ currency: "USD", orders: data.orders, next_cursor: data.next_cursor }} />
  </section>;
}

function OrderForm({ app, ready }: { app: App; ready: boolean }) {
  const [lines, setLines] = useState([1]);
  const nextLine = useRef(2);
  const pending = useRef(false);
  const request = useRef<{ key: string; order: Order } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [receipt, setReceipt] = useState<Receipt>();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || pending.current || receipt) return;
    const fields = new FormData(event.currentTarget);
    const draft = {
      customer_id: Number(fields.get("customer")),
      sold_on: String(fields.get("date")),
      items: lines.map(line => ({ product_id: Number(fields.get(`product-${line}`)), quantity: Number(fields.get(`quantity-${line}`)) }))
    };
    if (new Set(draft.items.map(item => item.product_id)).size !== draft.items.length) {
      setError("List each product once with its total quantity.");
      return;
    }
    const key = JSON.stringify(draft);
    const submission = request.current?.key === key ? request.current :
      { key, order: { ...draft, request_id: crypto.randomUUID() } };
    request.current = submission;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const result = await app.callServerTool({ name: "create_order", arguments: submission.order });
      if (result.isError) {
        const firstText = result.content?.find(item => item.type === "text");
        setError(firstText?.text || "The order could not be confirmed. Retry with the same details.");
        return;
      }
      const data = result.structuredContent as Receipt | undefined;
      if (!data || data.request_id !== submission.order.request_id || !Number.isInteger(data.order_id)) {
        setError("No receipt was returned. Retry with the same details.");
        return;
      }
      setReceipt(data);
    } catch {
      setError("The connection interrupted the order. Retry with the same details.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return <section className="order-widget" aria-labelledby="form-title">
    <header className="order-hero">
      <div><h1 id="form-title">{receipt ? "Order confirmed" : "Create a sales order"}</h1>
        <p>{receipt ? `Order #${receipt.order_id}` : "Add the customer, sale date, and products."}</p>
      </div>
      <div className="order-mark" aria-hidden="true">{receipt ? "✓" : <i />}</div>
    </header>
    {receipt ? <div role="status" className="order-receipt">
      <dl>
        <div><dt>Sale date</dt><dd>{receipt.sold_on}</dd></div>
        <div><dt>Customer ID</dt><dd>{receipt.customer_id}</dd></div>
        <div className="receipt-total"><dt>Order total</dt><dd>{usd.format(Number(receipt.total))}</dd></div>
      </dl>
    </div> :
      <form onSubmit={submit}>
        <fieldset className="order-body" aria-label="Order details" disabled={!ready || busy} aria-busy={busy}>
          <div className="order-panel">
            <h2>Order details</h2>
            <div className="fields">
              <label>Customer ID<input name="customer" type="number" min="1" max="2147483647" required /></label>
              <label>Sale date<input name="date" type="date" required /></label>
            </div>
          </div>
          <div className="order-panel">
            <div className="order-panel-heading"><h2>Line items</h2><span>{lines.length} {lines.length === 1 ? "item" : "items"}</span></div>
            {lines.map((line, i) => <fieldset className="order-line" key={line}>
              <legend>Item {i + 1}</legend>
              <div className="fields line-fields">
                <label>Product ID<input name={`product-${line}`} type="number" min="1" max="2147483647" required /></label>
                <label>Quantity<input name={`quantity-${line}`} type="number" min="1" max="10000" defaultValue="1" required /></label>
              </div>
              {lines.length > 1 && <button type="button" className="quiet remove-line" onClick={() => setLines(items => items.filter(item => item !== line))}>Remove item {i + 1}</button>}
            </fieldset>)}
            {lines.length < 25 && <button type="button" className="quiet add-line" onClick={() => {
              const line = nextLine.current++;
              setLines(items => [...items, line]);
            }}><span aria-hidden="true">+</span> Add another item</button>}
          </div>
          {error && <p role="alert" className="error">{error}</p>}
          <div className="order-footer">
            <p>{ready ? "Total is calculated from the catalog prices." : "Connecting to Stockroom…"}</p>
            <button type="submit">{busy ? "Submitting…" : "Submit order"}{!busy && <span aria-hidden="true"> →</span>}</button>
          </div>
        </fieldset>
      </form>}
  </section>;
}

const element = document.getElementById("root")!;
const view = element.dataset.view;
const root = createRoot(element);
const app = new App({ name: "Stockroom", version: "1.0.0" }, {});
let ready = false;
let result: Parameters<NonNullable<typeof app.ontoolresult>>[0] | undefined;

type ReportStatus = {
  run_id: string; status: string; year: number; reason: string | null;
  summary: { revenue_cents: number; orders: number } | null;
};

function TaskStatus({ initial }: { initial: ReportStatus }) {
  const [updated, setUpdated] = useState<ReportStatus>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const report = updated ?? initial;
  return <section className="card">
    <h2>Sales report · {report.year}</h2>
    <p aria-live="polite">{report.status.replaceAll("_", " ")}{report.reason && ` · ${report.reason}`}</p>
    {report.summary && <p>{new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" })
      .format(report.summary.revenue_cents / 100)} across {report.summary.orders} orders</p>}
    {error && <p role="alert">{error}</p>}
    <button disabled={busy} onClick={async () => {
      setError("");
      setBusy(true);
      try {
        const response = await app.callServerTool({ name: "get_report_status", arguments: { run_id: report.run_id } });
        if (response.isError || !response.structuredContent) throw new Error("No report");
        setUpdated(response.structuredContent as unknown as ReportStatus);
      } catch {
        setError("Could not refresh the report. Try again.");
      } finally {
        setBusy(false);
      }
    }}>{busy ? "Refreshing…" : "Refresh status"}</button>
  </section>;
}

function InventoryView({ data }: { data: { business_name?: string | null; currency?: string; products?: Array<{ product_id: number; sku: string; name: string; category: string; weight_gm: number | null; selling_price: string | null; on_hand: number; reorder_point: number; unit_cost: string }>; products_count?: number; low_stock?: number; inventory_value?: string } }) {
  const lowStock = getLowStockCount(data);
  const currency = data.currency ?? "USD";
  const money = (value: string | number) => new Intl.NumberFormat(undefined, { style: "currency", currency }).format(Number(value));
  return <section aria-labelledby="inventory-title"><header><h1 id="inventory-title">{data.business_name ? `${data.business_name} Inventory` : "Stockroom Inventory"}</h1><span>{lowStock} low stock</span></header>
    {data.inventory_value !== undefined && <div className="dashboard-kpis"><article><strong>{data.products_count ?? 0}</strong><span>Products</span></article><article><strong>{lowStock}</strong><span>Low stock</span></article><article><strong>{money(data.inventory_value)}</strong><span>Inventory value ({currency})</span></article></div>}
    {data.products && <div className="table-scroll" tabIndex={0}><table><thead><tr><th>SKU</th><th>Product</th><th>Category</th><th>Weight</th><th>On hand</th><th>Reorder point</th><th>Selling price</th><th>Cost</th></tr></thead><tbody>{data.products.map(product => <tr key={product.product_id}><td>{product.sku}</td><td>{product.name}</td><td>{product.category || "—"}</td><td>{product.weight_gm === null ? "—" : `${product.weight_gm} g`}</td><td>{product.on_hand}</td><td>{product.reorder_point}</td><td>{product.selling_price === null ? "—" : money(product.selling_price)}</td><td>{money(product.unit_cost)}</td></tr>)}</tbody></table></div>}
  </section>;
}

function render() {
  if (result?.isError) {
    const firstText = result.content?.find(item => item.type === "text");
    root.render(<p role="alert" className="error">{firstText?.text || "The request could not be completed."}</p>);
    return;
  }
  const data = result?.structuredContent;
  if (view === "orderForm") root.render(<OrderForm app={app} ready={ready} />);
  else if (view === "orders" && data && typeof data === "object" && "orders" in data && Array.isArray(data.orders)) {
    root.render(<OrdersTable data={data as Orders} />);
  } else if (view === "sales" && data && typeof data === "object" && "rows" in data && Array.isArray(data.rows)) {
    root.render(<SalesChart data={data as Summary} />);
  } else if (view === "dashboard" && data && typeof data === "object" && "orders" in data && "revenue" in data) {
    root.render(<Dashboard data={data as DashboardData} />);
  }
  else if (view === "report" && data && typeof data === "object" && "run_id" in data && typeof data.run_id === "string") {
    root.render(<TaskStatus key={data.run_id} initial={data as ReportStatus} />);
  } else if (view === "inventory" && data && typeof data === "object") root.render(<InventoryView data={data as Parameters<typeof InventoryView>[0]["data"]} />);
  else root.render(<p role="status">{result ? "No data was returned for this view." : "Loading Stockroom data…"}</p>);
}

app.ontoolresult = value => { result = value; render(); };
const updateTheme: NonNullable<typeof app.onhostcontextchanged> = context => {
  if (context.theme) applyDocumentTheme(context.theme);
  if (context.styles?.variables) applyHostStyleVariables(context.styles.variables);
  const insets = context.safeAreaInsets;
  if (insets) document.body.style.padding = `${insets.top}px ${insets.right}px ${insets.bottom}px ${insets.left}px`;
};
app.onhostcontextchanged = updateTheme;
render();
app.connect().then(() => {
  ready = true;
  const context = app.getHostContext();
  if (context) updateTheme(context);
  render();
}).catch(() => root.render(<p role="alert" className="error">The widget could not connect. Use the chat response or try again.</p>));

