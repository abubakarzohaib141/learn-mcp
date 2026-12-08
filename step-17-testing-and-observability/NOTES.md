# Step 17 notes

Live MCP URL: https://learn-mcp-step-17.learn-mcp-step-16-abubakar.workers.dev/mcp

## Verification

- Automated typecheck: passed.
- Workers-runtime tests: 47 passed, 1 skipped across 12 test files.
- Architecture check: passed with `npm run check:architecture`.
- Deployment dry run: passed with all Step 17 bindings present.
- Deployment: live Worker deployed successfully.
- Eval set: 30 prompts in `evals/prompts.json`. The automated Claude choice-only eval was not run because no Anthropic API key or authenticated bearer token was available; no result is claimed.
- Manual Claude and ChatGPT connector screenshots: `claude.png`, `chatgpt.png`, `claude-sales.png`, and `chatgpt-sales.png`.
- Workers Logs/Traces screenshot: `cloudflare-log.png`. It shows trace spans and a successful `list_orders` tool log, plus a transient database-connection warning that was retained rather than hidden.
- CI screenshot: _Add `ci.png` after the GitHub Actions run succeeds._

## Architecture failure demonstration

I temporarily added a direct `pg` import to `src/index.ts`. The architecture check failed with:

```text
Architecture violation: database imports crossed the database boundary:
src/index.ts (direct pg import)
```

I removed the temporary import and reran the check successfully.

## Project defence video

Video link: _Add your Step 17 defence video link here._

## Reflection

What I learned: I learned how Workers-runtime tests, structured logs, traces, and tenant-scoped tools work together to prove an MCP server is behaving safely.
What was hard and how I got past it: The manual client checks exposed missing embeddings and incomplete test data, so I seeded the separate companies, generated embeddings, and recorded abstentions instead of inventing answers.
What I will learn next on my own: I will learn how to turn the manual prompt set into a repeatable authenticated evaluation pipeline and how to investigate production traces efficiently.
