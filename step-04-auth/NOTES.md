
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

- [x] D1 database created
- [x] KV namespace created
- [x] Better Auth configuration added
- [x] Organization configuration added
- [x] Tenant-scoped note operations added
- [x] Admin-only membership tool added
- [ ] Better Auth schema generated and applied
- [ ] CIMD secure transport implemented
- [ ] OAuth sign-in and consent screens completed
- [ ] Authentication tests completed
- [ ] Deployed and tested with Claude
- [ ] Deployed and tested with ChatGPT

## Reflection

What I learned:
I learned how Better Auth, D1 and the organization plugin work together to authenticate a user and scope notes to a company.

What was hard and how I got past it:
The hardest part was matching the OAuth account to the correct company membership, so I checked the D1 membership records and retested the protected notes tools.

What I will learn next:
I will learn how to move the company-scoped data from KV into normalized Neon tables in Step 05.
