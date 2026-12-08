https://learn-mcp-step-07.abubakarbinzohaib.workers.dev/mcp

# Step 07 — Multi-tenant Stockroom

## Live verification

The shared account connected as Abu Bakar Bin Zohaib’s Company and listed demo orders in ChatGPT and Claude. The enterprise account connected as Abubakar’s Company. Claude created enterprise order **97** for **2027-02-07** with a total of **$13.50 USD**. ChatGPT listed the same order under the enterprise account.

Both clients returned **zero orders on 2027-02-07** while connected to the shared account. The enterprise order served as a distinct record because the two companies initially received the same demo seed.

| Client | Shared company orders | Enterprise order | Shared isolation check |
| --- | --- | --- | --- |
| ChatGPT | [Shared orders listed](chatgpt-shared-orders.png) | [Order 97 listed](chatgpt-enterprise.png) | [Zero orders on the test date](chatgpt.png) |
| Claude | [Shared orders listed](claude-shared-orders.png) | [Order 97 created](claude-enterprise.png) | [Zero orders on the test date](claude.png) |

[TENANCY.md](TENANCY.md) records the architecture and local verification. The local suite passed 33 Worker tests and the separate PostgreSQL isolation matrix.

## Reflection

- I learned how Stockroom binds a connector token to one company, checks current membership, and routes requests to the shared or dedicated database.
- The hardest part was switching accounts during live testing. I signed in with each account in the authorization browser, checked the connected company with `list_my_companies`, and used one enterprise-only order to verify isolation.
- Next I want to learn how to keep search results and their citations scoped to the active company.
