# Cross-client test plan

Run each test against staging first, then production after approval. Record the result and screenshot in `NOTES.md`.

- [ ] Connect the staging `/mcp` URL in claude.ai and verify OAuth.
- [ ] Connect the same staging URL in Claude Desktop and verify OAuth.
- [ ] Connect the same staging URL as a custom MCP server in ChatGPT.
- [ ] List the connected company in each client; confirm the same tenant is selected.
- [ ] Run `list_orders` and confirm pagination and tenant-scoped data.
- [ ] Run the sales summary and confirm the widget or structured fallback renders.
- [ ] Run one safe write with confirmation in each client, then verify the result read-only.
- [ ] Inspect Workers Logs for `mcp.tool`, trace spans, request IDs and environment fields.
- [ ] Repeat the read-only checks against production after the release.

