[Live Step 10 MCP endpoint](https://learn-mcp-step-10.abubakarbinzohaib.workers.dev/mcp)

# Step 10 Skills over MCP

**Project defence video link:** [Watch the Step 10 defence](https://youtu.be/zH17nTzbSks?si=KCiqNEPYW5P35s8n)

## Questions and answers

### What did Step 10 add?

The shared `monthly-sales-review` skill describes how to use `get_sales_summary` and `list_orders` to gather revenue and order evidence, choose a widget, and summarize the results. The private `company-playbook` skill supplies the connected company's sales target, product terms, and sign-off steps. Tool descriptions still define units, limits, pagination, and confirmation rules. See [the shared skill](skills/monthly-sales-review/SKILL.md).

### How does a playbook update work end to end?

`update_company_playbook` validates and limits the three settings. The Worker resolves the company and current role from the authenticated request and checks that the caller is an admin. The tool replaces the settings in that company's routed Neon database and returns `updated: true`. The next skill read renders the new values as quoted JSON reference data. Those values grant no permissions and trigger no sign-off actions. See [tool registration](src/index.ts), [playbook storage](src/playbook.ts), and [skill rendering](src/skills.ts).

### How does Stockroom keep company playbooks separate?

The SDK exposes `skills/list`, `skills/get`, and reads through `resources/read`. Stockroom builds the visible playbook URI from the verified company and accepts only the caller's own playbook URI or the shared skill URI. Forced Neon row-level security scopes the underlying settings. The extension sets `cacheScope: "private"` and `ttlMs: 0`. The SDK hashes the rendered bytes, so edited settings change the digest that clients use to recognize a new version. Skill approval happens in the client when supported. See [skill tests](test/skills.test.ts) and [the Neon migration](db/migrations/009_company_playbooks.sql).

### What passed locally and on the deployed server?

- Local typecheck passed and 38 tests passed. The tests cover the shared skill, foreign URI denial, admin restrictions, digest changes, and quoted-data rendering.
- MCP Inspector verified both skill files and their SHA-256 digests under both test accounts. After the admin update, the shared skill digest stayed the same and the shared company's playbook digest changed.
- The enterprise account's `skills/list` showed its own playbook. Calls to `skills/get` and `resources/read` for the shared company's playbook returned errors. `skills/get` on the enterprise account's own playbook returned `cacheScope: "private"` and `ttlMs: 0`. See [Inspector evidence](inspector-private-cache.png).
- Claude and ChatGPT reported that `monthly-sales-review` was unavailable in the tested chats. Both completed a November 2026 review through the read-only tools and reported USD 2,011.50 in revenue. Both also confirmed the admin playbook update. See [Claude evidence](claude.png), [ChatGPT evidence](chatgpt.png), and the [MCP client support matrix](https://modelcontextprotocol.io/extensions/client-matrix).

## Reflection

- I learned how an MCP server can share one sales-review procedure while keeping each company's playbook private.
- The hardest part was checking skills when my chats couldn't load them, so I used MCP Inspector with two accounts to verify both skill files and the company boundary.
- Next I'll practice testing what happens when someone loses access while a background job is still running.
