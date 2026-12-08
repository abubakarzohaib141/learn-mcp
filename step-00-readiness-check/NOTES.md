# Step 00: Readiness Check

This file is prepared from the project history. Confirm the current version output and fill in each check from your own test before tagging Step 00.

## Tool versions

| Tool | Version recorded in project history | Current check |
| --- | --- | --- |
| Node.js | `v26.14.0` | Run `node --version` and confirm: ______ |
| npm | Not recorded | Run `npm --version`: ______ |
| Git | Not recorded | Run `git --version`: ______ |
| Wrangler | `4.171.0` (later `4.171.1`) | Run `npx wrangler --version`: ______ |

## Seven readiness checks

| Check | Passed? | What I read / evidence |
| --- | --- | --- |
| Git and GitHub | Confirm after doing the Step 00 check | I have commits and tags in this repository; confirm you can review a diff and push your own tag in GitHub Desktop. |
| The terminal | Confirm after doing the Step 00 check | I have run Node, npm, Wrangler and Cloudflare commands in the step folders. |
| Reading TypeScript | Not recorded | Complete the TypeScript reading exercise and write what you understood here. |
| HTTP, JSON and APIs | Not recorded | Complete the HTTP/JSON exercise and write what you understood here. |
| SQL basics | Confirm after doing the Step 00 check | I have run SQL against D1 and Neon; complete the Step 00 SQL exercise and record the result. |
| Keeping secrets safe | Not passed yet | I previously pasted connection credentials and identifiers into chat. Rotate any exposed live credentials, then complete the secrets exercise before marking this passed. |
| Working with Claude in a Claude project | Confirm after doing the Step 00 check | I have used Claude with this project; verify the project instructions, least-access settings, plan approval and skill exercise. |

## Reflection — complete in my own words

What I learned: I learned that building an MCP server takes more than writing tools: I also need to check authentication, company data boundaries, deployments, and how the client actually responds.

What was hard and how I got past it: Cloudflare and database setup had several small steps, and an apparently successful deploy did not always mean the connector was ready. I checked command output, tested the live connection, and fixed the missing configuration one piece at a time.

What I will learn next on my own: I will keep improving at reading TypeScript and tracing a request from the client through authentication to the database, so I can diagnose problems with less help.

Step 00 is not complete until you have finished the checks, completed this reflection, and committed and pushed the file with the `step-00-done` tag.
