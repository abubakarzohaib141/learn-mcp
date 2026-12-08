https://learn-mcp-step-18.learn-mcp-step-16-abubakar.workers.dev/mcp

# Step 18 notes

## Evidence

- Staging URL: https://learn-mcp-step-18-staging.learn-mcp-step-16-abubakar.workers.dev/mcp
- Production URL: https://learn-mcp-step-18.learn-mcp-step-16-abubakar.workers.dev/mcp
- Claude screenshot: `claude.png` — production smoke test passed with company, settings, orders and November revenue.
- ChatGPT screenshot: `chatgpt.png` — production smoke test passed with company, settings, orders and November revenue.
- Typecheck: passed.
- Tests: 47 passed, 1 skipped.
- Architecture check: passed.
- Staging and production dry-runs: passed.
- Staging and production deployments: completed.
- Project defence video: add the link after recording.

## Reflection

What I learned: I learned how separate environments, CI gates and rollback procedures protect a live MCP server.

What was hard and how I got past it: Keeping each environment's databases, secrets and tenant data separate was the hardest part; I documented the bindings and deferred deployment until the IDs are created.

What I will learn next on my own: I will learn how to use protected GitHub environments and Cloudflare version rollbacks during a real release.
