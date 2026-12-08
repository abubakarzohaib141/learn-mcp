# Observability

The Worker has Wrangler observability enabled. Every authenticated MCP request emits one compact JSON `mcp.tool` record with the tool, method, tenant and user IDs, request ID when supplied, duration, HTTP status and outcome. It never logs bearer tokens, connection strings or full tool arguments.

Database work is wrapped in `trace.span.start` and `trace.span.end` records (`sales.read` or `sales.write`) with tenant-safe attributes and duration. Queue, Workflow and Durable Object handlers should use the same `withObservedSpan` helper when their Step 21 changes add new work.

Use the Cloudflare dashboard's Worker Logs and Traces views for the deployed Worker. Filter by `type:mcp.tool`, `tool`, `orgId`, `requestId`, or `outcome`. A failed request should have a matching span end with `outcome:error` and an `errorType`, but no secret or full business payload.

