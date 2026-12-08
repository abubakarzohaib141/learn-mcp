# Step 00: Readiness Check

This file is prepared from the project history. Confirm the current version output and fill in each check from your own test before tagging Step 00.

## Tool versions

| Tool | Current version checked | Result |
| --- | --- | --- |
| Node.js | `v26.14.0` | Does not meet the README's Node 24 LTS requirement (`24.22.1` or later). |
| npm | `11.21.3` | Version command succeeded. |
| Git | `2.55.0.windows.3` | Version command succeeded. |
| Wrangler | `4.171.0` | Version command succeeded using the Step 01 local Wrangler binary. |

## Seven readiness checks

| Check | Passed? | What I read / evidence |
| --- | --- | --- |
| Git and GitHub | Not verified | `origin` points to `abubakarzohaib141/learn-mcp`, branch is `main`, and prior step tags are present. The GitHub Desktop diff/commit/tag/push exercise has not been verified. |
| The terminal | Partial | Node, npm, Git and Wrangler print versions; Node is v26, while this step specifically requires Node 24 LTS 24.22.1 or later. Set `STOCKROOM_ENV=dev` printed `dev`; a separate process had no value after the variable was removed. |
| Reading TypeScript | Pass (exercise answered) | `quantity: 2.5` fails `.int()` validation and returns `{ ok: false, message: "sku and a positive whole quantity are required" }` without fetching. `await` waits for the fetch response. A 404 returns `{ ok: false, message: "Stock service answered 404" }`. |
| HTTP, JSON and APIs | Pass | `curl.exe` returned `HTTP/1.1 200 OK`, `content-type: application/json; charset=utf-8`, and JSON `default_branch: main`. A missing repository returns 404. |
| SQL basics | Pass (exercise answered) | The query returns one row, `Karachi Foods | 500`: `WHERE` excludes the 50 order before grouping, then the two remaining order totals are summed. `orders.customer_id` references `customers.id`. |
| Keeping secrets safe | Not passed | `.gitignore` excludes `.dev.vars`, `.env`, and `.env.*` (with example exceptions). Use `.dev.vars` locally and `wrangler secret put NEON_URL` in production. Rotate exposed credentials first; rotation is not verified here. |
| Working with Claude in a Claude project | Not verified | I have used Claude during this bootcamp, but the project access settings, permission exercise, and manual skill-selection exercise were not verifiable from this terminal session. |

## Reflection — complete in my own words

What I learned: I learned that building an MCP server takes more than writing tools: I also need to check authentication, company data boundaries, deployments, and how the client actually responds.

What was hard and how I got past it: Cloudflare and database setup had several small steps, and an apparently successful deploy did not always mean the connector was ready. I checked command output, tested the live connection, and fixed the missing configuration one piece at a time.

What I will learn next on my own: I will keep improving at reading TypeScript and tracing a request from the client through authentication to the database, so I can diagnose problems with less help.

Step 00 is not complete yet: install/use Node 24 LTS 24.22.1 or later, complete the GitHub Desktop and Claude project checks, rotate any exposed credentials, then update this table. After all checks pass, commit and push the file with the `step-00-done` tag.
