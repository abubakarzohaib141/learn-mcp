# Stockroom Inventory client handover

## Client and review record

- Client: Stockroom, the fictional client used by this bootcamp.
- Discovery interview: not conducted.
- Demo date: not conducted.
- Client verdict: pending; no real customer or classmate has reviewed this build yet.
- Record updated: 2026-12-09.

This is a proposal and handover draft, not evidence of customer discovery, a live demo, or client acceptance.

## Proposed scope

Stockroom Inventory covers company-scoped product catalog, stock movements, suppliers, low-stock KPIs and draft purchase orders. It does not send a purchase order, charge a card, or change supplier records without a separately confirmed workflow.

## Proposed price

The software proposal is $499/month plus a $1,500 setup fee for a small distributor. Validate the price in a client interview against onboarding, Cloudflare runtime, Neon storage and queries, Workers AI usage, monitoring, support and payment fees before offering it as a quote. These are proposed prices, not a client-approved quote.

## Acceptance tests

The following are draft acceptance criteria, not client-tested results. Replace each status after a real client or classmate tries the app.

| Client outcome | Status | Evidence |
| --- | --- | --- |
| Staff see only their company's products and current stock. | Not tested | No client demo recorded. |
| A manager can find suppliers and create a draft purchase order. | Not tested | No client demo recorded. |
| One company cannot read another company's inventory or suppliers. | Not tested with client | Automated tenant checks are tracked in the project test suite. |
| Low-stock results include items at or below the reorder point. | Not tested with client | No client demo recorded. |
| Claude and ChatGPT open the right inventory screen from a natural-language request. | Not tested with client | No client demo recorded. |
