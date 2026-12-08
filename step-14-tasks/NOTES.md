# Step 14 MCP report Tasks

[Live Step 14 MCP endpoint](https://learn-mcp-step-14.mcp-459.workers.dev/mcp)

Ask the client to generate a 2026 sales report. Use a Tasks-enabled client to watch the returned handle through `tasks/get`. Use `get_report_status` to open the report widget and refresh it. The ordinary `start_sales_report` tool remains available. An admin who owns the report approves publication with `approve_report`.

Try a 2025–2026 task to exercise the range confirmation. Decline and check that the task cancels. Try cancelling a second task before publication, and check its run in Workflows. A different company should receive a task-not-found error for the same ID.

Apply migration 012 on both tenant databases and provision Step 14-specific resources. Deployed Claude and ChatGPT support has yet to be tested. See the [MCP client support matrix](https://modelcontextprotocol.io/extensions/client-matrix).

## Verification

- D1 migrations applied successfully, including the OAuth and tenant tables.
- Neon migration `012_report_tasks.sql` applied to both shared and enterprise branches.
- The deployed Worker exposes the Tasks-backed `SALES_REPORT` Workflow, Durable Object, D1, KV, AI, and both Hyperdrive bindings.
- Deployment URL: `https://learn-mcp-step-14.mcp-459.workers.dev`.
- Local checks passed: 46 tests passed and 1 was skipped.
- Claude and ChatGPT each started a 2026 report task, checked it at `awaiting_approval`, approved and published it, and displayed the final TaskStatus report widget.
- The captured demo company had no 2026 orders, so both published reports correctly showed USD 0.00 and zero orders.
- Evidence files: `claude-started.png`, `claude-status.png`, `claude-completed.png`, `chatgpt-started.png`, `chatgpt-status.png`, and `chatgpt-completed.png`.

## Reflection

- I learned how MCP Tasks gives a standard handle for a long-running Workflow and lets the client retrieve progress and results later.
- The hardest part was tracking each client’s task handle through approval; I used the exact handle returned by each client before checking and publishing.
- Next, I will learn how to publish and consume durable events safely across tenants in Step 15.
