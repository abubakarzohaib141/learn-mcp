# Step 16 security hardening

Live MCP URL: https://learn-mcp-step-16.learn-mcp-step-16-abubakar.workers.dev/mcp

Project defence video: https://youtu.be/NBwASAahKx8

For a demo, try removing a member from a test company. Read the confirmation prompt and stop. Try again and confirm. Then check that an old token from the removed user is rejected. Try the same confirmation from a second company and expect it to be refused.

The fallback uses the same sealed proof as the form. Start a new confirmation if it expires or its arguments change. Audit metadata is written to Worker logs and excludes tool arguments and tokens. See [SECURITY.md](SECURITY.md).

Before a live test, provision Step 16 resources and set a fresh `CONFIRMATION_SECRET` alongside the auth secret.

What I learned: I learned how confirmations, tenant checks, and untrusted-data handling protect an MCP server.
What was hard and how I got past it: Invitation testing was difficult because the invited email, verified account, and active session had to match exactly; I checked the D1 records and retried with the correct account.
What I will learn next on my own: I will learn how to add stronger automated security checks and observability to the next step.
