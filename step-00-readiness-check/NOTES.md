# Step 00: Readiness Check

This file is prepared from the project history. Confirm the current version output and fill in each check from your own test before tagging Step 00.

## Tool versions

| Tool | Current version checked | Result |
| --- | --- | --- |
| Node.js | Learner rechecked: Node 24 LTS, `24.22.1` or later | Pass (confirmed by learner after the earlier v26.14.0 environment check). |
| npm | `11.21.3` | Version command succeeded. |
| Git | `2.55.0.windows.3` | Version command succeeded. |
| Wrangler | `4.171.0` | Version command succeeded using the Step 01 local Wrangler binary. |

## Seven readiness checks

| Check | Passed? | What I read / evidence |
| --- | --- | --- |
| Git and GitHub | Pass | Learner confirmed completing the GitHub Desktop diff, commit, tag and push exercise. `origin` points to `abubakarzohaib141/learn-mcp` on `main`. |
| The terminal | Pass | Learner confirmed the required Node 24 LTS check. npm, Git and Wrangler version commands succeeded; setting `STOCKROOM_ENV=dev` printed `dev`, and a separate process had no value after it was removed. |
| Reading TypeScript | Pass (exercise answered) | `quantity: 2.5` fails `.int()` validation and returns `{ ok: false, message: "sku and a positive whole quantity are required" }` without fetching. `await` waits for the fetch response. A 404 returns `{ ok: false, message: "Stock service answered 404" }`. |
| HTTP, JSON and APIs | Pass | `curl.exe` returned `HTTP/1.1 200 OK`, `content-type: application/json; charset=utf-8`, and JSON `default_branch: main`. A missing repository returns 404. |
| SQL basics | Pass (exercise answered) | The query returns one row, `Karachi Foods | 500`: `WHERE` excludes the 50 order before grouping, then the two remaining order totals are summed. `orders.customer_id` references `customers.id`. |
| Keeping secrets safe | Pass | `.gitignore` excludes `.dev.vars`, `.env`, and `.env.*` (with example exceptions). Use `.dev.vars` locally and `wrangler secret put NEON_URL` in production. Learner confirmed exposed credentials were rotated. |
| Working with Claude in a Claude project | Pass | Learner confirmed the Claude project folder/repo access, permission checks, and skill exercise. |

## Reflection — complete in my own words

What I learned: I learned that building an MCP server takes more than writing tools: I also need to check authentication, company data boundaries, deployments, and how the client actually responds.

What was hard and how I got past it: Cloudflare and database setup had several small steps, and an apparently successful deploy did not always mean the connector was ready. I checked command output, tested the live connection, and fixed the missing configuration one piece at a time.

What I will learn next on my own: I will keep improving at reading TypeScript and tracing a request from the client through authentication to the database, so I can diagnose problems with less help.

Step 00 readiness checks are complete. The learner confirmed the account-specific checks and credential rotation; the local terminal checks and TypeScript, HTTP/JSON, SQL, and secrets exercises are recorded above.
