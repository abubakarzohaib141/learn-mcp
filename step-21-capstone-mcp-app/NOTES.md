# Step 21 notes

Live MCP URL: https://learn-mcp-step-21.stockroom-step20-abubakar.workers.dev/mcp

## Videos

Project defence and demo video: https://youtu.be/4BNcCMh2hW4?si=DkRvbOdcr0htwUPA

## Product decision

Stockroom Inventory is an AI-native inventory and purchasing assistant for small distributors. The core is intentionally narrow: products and stock, suppliers, draft purchase orders, tenant-safe data, four intent-driven screens, security, tests and production deployment.

## Extras chosen

- **Search by meaning:** Stockroom staff ask about supplier terms and catalog descriptions in natural language; keyword search alone misses synonyms. It uses the existing pgvector/Workers AI path and costs Workers AI embedding usage plus Neon vector storage.
- **Durable Objects:** A purchase-order draft must survive several messages without conflicting writes; a per-user object is simpler and safer than putting draft state in Postgres or KV. It costs Durable Object requests and storage.
- **Self-serve billing:** Stockroom sells this product to many companies, so company-scoped plans and usage limits are useful; a one-off client would be invoiced instead. It uses Stripe test mode and webhook delivery.
- **Durable background jobs:** the inherited Queues, Workflows, Tasks and Events paths remain available for imports, reports and audit delivery, so an inventory client can add replenishment jobs without blocking an MCP call.

## Extras left out

SSO, enterprise databases, KV caching as a new inventory feature, and directory listing are left out of the capstone build until a real client brief requires them. The inherited background-job paths are retained and documented above; the inventory core remains usable through plain MCP tools in clients without optional extensions.

## Reflection

What I learned: how to turn a client brief into a small tenant-safe inventory product and deploy it across clients.
What was hard and how I got past it: configuring separate environments and Stripe webhooks, then checking each connection with real read-only tests.
What I will learn next on my own: how a real distributor measures reorder accuracy and supplier lead-time variance.
