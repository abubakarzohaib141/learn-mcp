https://learn-mcp-step-19.learn-mcp-step-19-abubakar.workers.dev/mcp

# Step 19 notes

## Evidence

- Staging URL: https://learn-mcp-step-19-staging.learn-mcp-step-19-abubakar.workers.dev/mcp
- Production URL: https://learn-mcp-step-19.learn-mcp-step-19-abubakar.workers.dev/mcp
- `claude.png`: Claude rendered the intent-driven sales dashboard for November 2026.
- `chatgpt.png`: ChatGPT rendered the same dashboard intent successfully.
- `claude-product-revenue.png`: Claude rendered the product-revenue chart widget.
- `chatgpt-product-revenue.png`: ChatGPT rendered the product-revenue chart widget.
- Typecheck: passed.
- Tests: 47 passed, 1 skipped.
- Architecture check: passed.
- Staging and production dry-runs: passed.
- Staging and production deployments: completed.

## Reflection

What I learned: I learned how a model can choose an approved dashboard widget from a plain-language request and fill it with tenant-scoped sales data.

What was hard and how I got past it: Keeping the three deployment environments and their Cloudflare and Neon resources separate was difficult; I checked every binding and deployment output before testing.

What I will learn next on my own: I will learn how to measure widget selection quality with larger cross-client evaluation sets and improve the dashboard's accessibility.
