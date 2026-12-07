https://learn-mcp-step-08.abubakarbinzohaib.workers.dev/mcp

# Step 08 retrieval

The Worker uses bge-m3 for both text stored in PostgreSQL and questions asked through MCP. Both must use the same embedding model so cosine similarity compares vectors in the same space. Each nonblank policy line is one passage with a citation to its original line number.

## Verification status

- The first real-model run at **0.60** found **8/10** expected citations in the top three and correctly abstained on **2/2** off-topic questions. The missed discount passage ranked first for both companies at **0.5623** and **0.5630**. The highest off-topic score was **0.3406**. The verification run at **0.55** found **10/10** expected citations and correctly abstained on **2/2** off-topic questions. Product search keeps **0.60**.
- The deterministic CI eval expects **10/10** answers in the top three and **2/2** correct abstentions. It runs the production SQL with two companies in the same disposable PostgreSQL database and checks visibility with the application tenant filter omitted. The fixture embedder tests the pipeline and RLS. The real model is needed to measure paraphrase quality.
- New policy tables force RLS and use a company-scoped foreign key. Uploads replace the document inside one transaction. Products inherit the existing product table's RLS.

## Live connector evidence

Both clients cited **Discounts, line 1** for the first-purchase discount. The shared company received **5%** and the enterprise company received **12%**. Both clients abstained on the Neptune question and matched **Storage Tote (ID 4)** by its description.

| Client | Shared policy | Abstention | Enterprise policy |
| --- | --- | --- | --- |
| ChatGPT | [5% citation](chatgpt.png) | [Off-topic question](chatgpt-abstention.png) | [12% citation](chatgpt-enterprise.png) |
| Claude | [5% citation](claude.png) | [Off-topic question](claude-abstention.png) | [12% citation](claude-enterprise.png) |

## Project defence

[Watch the Step 08 project defence](https://youtu.be/Z5NSs6-LNEI)

## Setup order

1. Install using `npm ci`, then run `npm run typecheck` and `npm test` from this folder.
2. Provision new Step 08 D1, KV and Hyperdrive resources. Branch each Step 07 Neon target separately. Keep Hyperdrive query caching off and point each binding to its own Step 08 destination. Use a fresh Worker auth secret and apply the copied D1 migrations.
3. Copy `.env.example` to a Git-ignored local file. Enter the two migration owner URLs and run `node --env-file=.env.step08 scripts/migrate-all.ts`. Both databases need the vector extension in the `stockroom_vector` schema. A local PostgreSQL admin can preinstall it there for testing when extension creation requires elevated database permissions.
4. After the two Step 08 test companies exist and their routes are set, seed the sales catalog with the inherited seed script. Add the two company IDs and Workers AI credentials to the ignored env file. Run `node --env-file=.env.step08 scripts/embed.ts`, then set the two restricted connector URLs and run `node --env-file=.env.step08 scripts/eval-retrieval.ts`.
5. Inspect the search plan and test three exact product ID lookups against semantic search. Add keyword search only if those checks justify it. Then run cited-answer, abstention, product-search and cross-company prompts in both clients, and capture the required evidence and project defence.

## Index and cost

Use `EXPLAIN (ANALYZE, BUFFERS)` in a tenant-scoped read transaction on the same nearest-neighbor query used by the tool. A small tenant can be cheaper to scan exactly. HNSW can reduce search time as the table grows, but a shared index can return fewer matching rows when the company filter is selective. Measure recall and latency before changing the search strategy.

A `vector(1024)` takes approximately 4.1 MB per 1,000 passages for the vectors alone, before text, row overhead and indexes. At 50 input tokens per passage and the published bge-m3 rate of $0.0118 per million input tokens, embedding 1,000 passages would cost about $0.00059 at that rate, before any free allowance. [Neon pgvector](https://neon.com/docs/extensions/pgvector) · [Workers AI bge-m3](https://developers.cloudflare.com/workers-ai/models/bge-m3/)

## Reflection

- I learned how Stockroom searches the connected company's policies by meaning and cites the exact document and line.
- The hardest part was understanding why the right discount rule was missing. I checked the scores, lowered the cutoff from 0.60 to 0.55, and verified that all ten citations came back while both off-topic questions still abstained.
- Next I want to learn how to show those answers and citations in an interactive MCP app.
