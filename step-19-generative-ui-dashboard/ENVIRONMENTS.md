# Step 19 environments

Step 19 keeps development, staging and production separate. Replace the zero IDs in `wrangler.jsonc` only after creating the matching Cloudflare and Neon resources.

| Environment | Worker | Purpose |
|---|---|---|
| dev | `learn-mcp-step-19-dev` | Local development and tests |
| staging | `learn-mcp-step-19-staging` | CI-gated release candidate and evals |
| production | `learn-mcp-step-19` | Customer traffic on the custom domain |

Secrets are set per Worker with Wrangler; they are never committed. Create separate D1, KV, Neon branches, Hyperdrive configs and queue resources for staging and production. Configure the production custom domain in Cloudflare, then set its exact HTTPS URL as `BETTER_AUTH_URL` before connecting clients.

Deploy commands (after IDs and secrets are filled):

```text
npm run deploy:dev
npm run deploy:staging
npm run deploy:production
```
