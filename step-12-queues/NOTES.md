# Step 12 queued CSV imports

[Live Step 12 MCP endpoint](https://learn-mcp-step-12.mcp-459.workers.dev/mcp)

Stockroom records an import and its source rows in Neon, then sends references in batches of up to 50. The queue carries the company, user, and request ID. It does not carry the CSV or database credentials. The producer responds with an import ID. The caller can retry an uncertain enqueue with the identical CSV and request ID.

The consumer checks the import owner and current admin role before processing each pending row through the tenant's database binding. A row lock serializes duplicate deliveries. A Neon transaction commits the order and its row status together. Invalid rows receive a reason. Unexpected failures retry, and the dead-letter consumer settles outstanding rows when the main queue runs out of attempts.

## Live prompts

As an admin in a seeded company, ask “Use Stockroom Step 12 to queue this demo order import. Show the import ID.” Paste this CSV:

```csv
customer_id,sold_on,product_id,quantity
1,2027-04-11,1,2
999999,2027-04-11,1,1
1,2027-02-31,1,1
```

Then ask “Check my import status for [import ID]. Give me pending, done, and failed counts with the row reasons.” Expect one saved order and two failed rows. Use the same request ID and CSV if testing a retry. From a different account, the import ID should return not found.

Provision separate Step 12 D1, KV and Hyperdrive resources and both Step 12 Neon branches. Create `learn-mcp-step-12-order-imports` and `learn-mcp-step-12-order-imports-dlq` in Cloudflare Queues. Apply migration `010_order_imports.sql` to both Neon branches. The Worker subscribes to the main and dead-letter queues at deploy time.

The input is capped at 24,000 characters and 500 data rows. The allowed columns contain IDs, a date and a quantity. Future file uploads could use a pre-signed R2 URL keyed by company and upload ID, with the consumer rechecking the uploader's current authorization.

## Verification

- D1 migrations `0000_bored_hemingway.sql`, `0001_oauth_company_selection.sql`, and `0002_tenant_routes.sql` applied successfully.
- Neon migration `010_order_imports.sql` applied to both the shared and enterprise branches.
- The deployed Worker exposes the import queue, dead-letter queue, D1, KV, AI, and both Hyperdrive bindings.
- Deployment URL: `https://learn-mcp-step-12.mcp-459.workers.dev`.
- Claude and ChatGPT both queued the three-row CSV and returned an import ID.
- Both clients then reported the seeded import finished with 1 completed row, 2 failed rows, and 0 pending rows. The failure reasons identified the unknown customer/product and invalid date.
- Evidence files: `claude-started.png`, `claude.png`, `chatgpt-started.png`, and `chatgpt.png`.

## Local queue verification

`npm test` exercises CSV validation and queue acknowledgement and retry behavior in the Workers runtime. To include the PostgreSQL integration case, point `TEST_DATABASE_URL` to a disposable loopback database with a name starting with `step12_test_`, using the connector role. The focused fixture needs migrations 001–006 and 010, and a customer and product with ID 1 under `import-fixture`. Run `npm test -- test/imports.test.ts`. The test supplies queue deliveries locally and writes orders to that disposable database.

## Reflection

- I learned how a queue lets the server process many order rows in the background while returning an import ID immediately.
- The hardest part was matching the demo data to the connected tenant; I seeded the company and reran the import until one row succeeded and two rows failed clearly.
- Next, I will learn how to turn this queued import into a durable multi-step Workflow in Step 13.
