# Step 13 sales-report Workflow

[Live Step 13 MCP endpoint](https://learn-mcp-step-13.mcp-459.workers.dev/mcp)

Start a 2026 report with `start_sales_report`, save the run ID, and check it with `get_report_status`. Once it is awaiting approval, approve it as the admin who started it and check the published results in USD cents. Try the same run ID from a different company and expect it to be refused.

Cloudflare persists the completed read steps and suspends the instance while it waits for approval. A maximum order ID fixes the upper boundary for the paged report. The publish step checks current membership for the starter and the admin role for the approver before changing the report status.

Use new D1, KV, Hyperdrive and Neon resources, apply migration 011 to both Neon branches, and create the Step 13 import queue and dead-letter queue. Check the named steps and retries in the Workflows dashboard after deployment.

## Verification

- D1 migrations `0000_bored_hemingway.sql`, `0001_oauth_company_selection.sql`, and `0002_tenant_routes.sql` applied successfully.
- Neon migrations `010_order_imports.sql` and `011_sales_reports.sql` applied to both shared and enterprise branches.
- The deployed Worker exposes `USER_STATE`, `SALES_REPORT`, `ORDER_IMPORTS`, the dead-letter queue, D1, KV, AI, and both Hyperdrive bindings.
- Deployment URL: `https://learn-mcp-step-13.mcp-459.workers.dev`.
- Claude evidence: report started, reached `awaiting_approval`, was approved and published, then verified as published (`claude-started.png`, `claude-awaiting-approval.png`, `claude-approved.png`, `claude-published.png`).
- ChatGPT evidence: report started, reached `awaiting_approval`, was approved and published, then verified as published (`chatgpt-started.png`, `chatgpt-awaiting-approval.png`, `chatgpt-approved.png`, `chatgpt-published.png`).
- The captured demo company had no 2026 orders, so both published reports correctly show USD 0.00 and zero orders.

## Reflection

- I learned how a Cloudflare Workflow saves each report step and pauses safely while it waits for an approval.
- The hardest part was connecting OAuth after deployment; I fixed the advertised URL so the metadata and token endpoints used the real Worker hostname.
- Next, I will learn how to move the same report workflow behind the standard MCP Tasks extension in Step 14.
