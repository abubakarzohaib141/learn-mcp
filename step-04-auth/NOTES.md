
# Step 04: Authentication with Better Auth and D1

Live MCP URL: https://learn-mcp-step-04.abubakarbinzohaib.workers.dev/mcp

Project defence video: https://youtu.be/nKGpLkZ1lFQ

## Implementation

- Better Auth provides OAuth authentication.
- Cloudflare D1 stores authentication and membership data.
- Workers KV stores Stockroom notes.
- JWT plugin provides signed tokens.
- Organization plugin manages companies and memberships.
- Each new user receives a personal company.
- Notes are scoped to the company and owner.
- list_company_members is restricted to admins.
- The MCP endpoint validates OAuth access tokens.

## Tenant isolation

Every note key uses:

org:<orgId>:user:<userId>:note:<noteId>

The company and user IDs are resolved by the server from the authenticated identity and D1 membership record. They are not accepted as tool arguments.

## Current implementation status

- [x] D1 database and KV namespace configured (recorded above)
- [x] Better Auth and organization plugin configured
- [x] Tenant-scoped notes and admin-only membership tool implemented
- [x] Better Auth schema and migration committed (`drizzle/0000_bored_hemingway.sql`)
- [x] CIMD transport implemented (`src/cimd-transport.ts`)
- [x] OAuth sign-in and consent pages implemented (`src/auth-pages.ts`)
- [x] Authentication tests are present (`test/oauth-flow.test.ts`, `test/tenant-membership.test.ts`, `test/cimd-transport.test.ts`)
- [x] Deployed and tested with Claude (recorded URL and screenshot above)
- [x] Deployed and tested with ChatGPT (recorded URL and screenshot above)

`npm test` passed: 6 test files and 37 tests passed (Vitest 4.1.12; 16.01 seconds, as reported in the terminal output).

## Reflection

What I learned:
I learned how Better Auth, D1 and the organization plugin work together to authenticate a user and scope notes to a company.

What was hard and how I got past it:
The hardest part was matching the OAuth account to the correct company membership, so I checked the D1 membership records and retested the protected notes tools.

What I will learn next:
I will learn how to move the company-scoped data from KV into normalized Neon tables in Step 05.
