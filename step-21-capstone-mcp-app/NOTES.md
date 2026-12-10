# Step 21 notes

Live MCP URL: https://learn-mcp-step-21.stockroom-step20-abubakar.workers.dev/mcp

## Videos

Project defence video: https://youtu.be/4BNcCMh2hW4?si=DkRvbOdcr0htwUPA

Three-minute product demo: https://youtu.be/qRCJUEifCAs

## Product decision

Stockroom Inventory is an AI-native inventory and purchasing assistant for small distributors. The core is intentionally narrow: products and stock, suppliers, draft purchase orders, tenant-safe data, four intent-driven screens, security, tests and production deployment.

## Architecture

Claude and ChatGPT connect to the Worker at `/mcp` through OAuth. Better Auth and D1 resolve the signed-in user and company; the tenant layer checks current membership and role before routing business work through Hyperdrive to shared Neon tables protected by `org_id` row-level security. Inventory, suppliers and purchase orders are stored in Neon. Durable Objects hold per-user draft state. Workers AI creates pgvector embeddings for product and policy search. MCP Apps widgets render the inventory, KPI and order-form screens. The implementation boundaries are documented in [ARCHITECTURE.md](ARCHITECTURE.md).

## Setup and release steps

1. Install dependencies with `npm ci` in this folder.
2. Use the ignored `.env.step21` and `.env.step21-secrets` files as described in [ENVIRONMENTS.md](ENVIRONMENTS.md); never commit their values.
3. Apply the Neon and D1 migrations, seed the shared company sales and inventory fixtures, then run `npm run embed` for the target company IDs so product search and policy retrieval have embeddings and passages.
4. Run `npm run typecheck`, `npm test`, and `npm run check:architecture`.
5. Deploy staging, verify the MCP connection and manual evals, then deploy production with the production secrets.

## Three-minute demo script

1. **0:00–0:30 — Connect.** Show Stockroom Step 21 in ChatGPT or Claude and identify the connected company and role.
2. **0:30–1:10 — Check stock.** Ask for inventory and low-stock items; point out the tote and packing-tape shortfalls.
3. **1:10–1:40 — Show the KPIs and suppliers.** Explain the $335.50 inventory value, two low-stock products and the supplier lead times.
4. **1:40–2:20 — Find a product and policy.** Search for Storage Tote and an unopened-returns rule; show the result and its source.
5. **2:20–3:00 — Demonstrate purchasing and safety.** Show the draft purchase-order result, explain it is not approved or sent, then state that every query is scoped to the connected company.

The draft purchase-order example is PO #4 from the manual evaluation. Do not create another draft just for the recording unless you intend to keep it.

## Evaluation results

- [ChatGPT manual evaluation](evals/chatgpt-manual.md): all 25 distinct prompts have a passing result after the sales fixtures, embeddings and policy fixtures were in place; the recent-orders prompt was run twice.
- [Claude manual evaluation](evals/claude-manual.md): records the supplied Claude transcript and the later retrieval repair. Retest product and policy search in Claude after the data repair if you need fresh Claude-specific screenshots.

## Extras chosen

- **Search by meaning:** Stockroom staff ask about supplier terms and catalog descriptions in natural language; keyword search alone misses synonyms. It uses the existing pgvector/Workers AI path and costs Workers AI embedding usage plus Neon vector storage.
- **Durable Objects:** A purchase-order draft must survive several messages without conflicting writes; a per-user object is simpler and safer than putting draft state in Postgres or KV. It costs Durable Object requests and storage.
- **Self-serve billing:** Stockroom sells this product to many companies, so company-scoped plans and usage limits are useful; a one-off client would be invoiced instead. It uses Stripe test mode and webhook delivery.
- **Durable background jobs:** the inherited Queues, Workflows, Tasks and Events paths remain available for imports, reports and audit delivery, so an inventory client can add replenishment jobs without blocking an MCP call.

## Extras left out

SSO, enterprise databases, KV caching as a new inventory feature, and directory listing are left out of the capstone build until a real client brief requires them. The inherited background-job paths are retained and documented above; the inventory core remains usable through plain MCP tools in clients without optional extensions.

## Service I would sell first

I would pilot a weekly, human-reviewed reorder pack for small distributors that still check stock manually: a verified low-stock exceptions list plus draft purchase orders for a manager to approve. I would quote **$75 per completed weekly review** for the pilot, priced per checked result rather than per seat; before quoting, I would confirm the client's volume and include my review time, setup, hosting, database, AI usage, monitoring, support, payment fees and tax in the cost calculation. I would run the first cycle with one client, measure corrections and time saved, and only automate or standardize it after the client accepts the result. The price is my test offer, not a market benchmark or an accepted client quote.

## Inventory smoke tests

Manual read-only smoke checks in ChatGPT, 9 December 2026. These cover the inventory list, KPI dashboard and supplier list; they are a deployment smoke test, not the complete 25-prompt evaluation.

- **Staging:** `list_inventory` returned 3 products and 270 units. Barcode Labels had 250 on hand (reorder point 100); Insulated Storage Tote had 12 (20); Packing Tape had 8 (30). `get_inventory_kpis` returned 3 products, 2 low-stock products and $335.50 inventory value, with shortages of 8 totes and 22 units of tape. `list_suppliers` returned Northstar Supply (7-day lead) and Harbor Wholesale (14-day lead).
- **Production:** The same three read-only checks returned the same sample inventory and supplier records. The KPI response reported 3 products, 2 low-stock products and $335.50 inventory value; the supplier response returned both suppliers and their lead times.
- **Sales data:** staging and production were seeded with 96 sample orders. November 2026 returns 8 orders totaling $2,011.50. An earlier empty recent-orders response was followed by a populated retry after seeding.
- The inventory and sales checks were read-only. Draft purchase order #4 was separately created as a test and remains a draft; it was not approved or sent. Screenshots are saved beside this file, including `chatgpt-staging-` and client-specific screenshots.

## Retrieval and policy smoke tests

The shared staging and production databases both contain the three sample policy documents from `evals/fixtures.ts` (Returns, Credit and Discounts) and embeddings for all six seeded sales products. Read-only retrieval checks in both environments found Storage Tote (sales product ID 4), Barcode Labels (sales product ID 5), the 30-day unopened returns rule (Returns, line 2), and the 30-day approved-credit payment term (Credit, line 1). The Claude transcript captured the earlier missing-data behavior; the ChatGPT eval log keeps that history and records the post-repair retrieval results.

## Reflection

What I learned: how to turn a client brief into a small tenant-safe inventory product and deploy it across clients.
What was hard and how I got past it: configuring separate environments and Stripe webhooks, then checking each connection with real read-only tests.
What I will learn next on my own: how a real distributor measures reorder accuracy and supplier lead-time variance.
