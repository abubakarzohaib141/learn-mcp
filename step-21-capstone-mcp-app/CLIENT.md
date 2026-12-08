# Stockroom Inventory client handover

## Scope

Stockroom Inventory covers company-scoped product catalog, stock movements, suppliers, low-stock KPIs and draft purchase orders. It does not send a purchase order, charge a card, or change supplier records without a separately confirmed workflow.

## Suggested price

Propose $499/month for a small distributor plus a $1,500 setup fee. The price covers Cloudflare Worker runtime, Neon storage/query costs, Workers AI search usage and support, with a margin for monitoring and maintenance.

## Acceptance tests

1. A staff member can see only their company's products and current stock.
2. A manager can find suppliers and create a draft purchase order.
3. A company cannot read another company's inventory or suppliers.
4. Low-stock results identify products at or below their reorder point.
5. Claude and ChatGPT can choose the stock table, KPI dashboard and purchase-order flow from natural-language requests.
