https://learn-mcp-step-09.abubakarbinzohaib.workers.dev/mcp

# Step 09 widget implementation

Stockroom exposes three MCP Apps. Their HTML resources are static. The host sends tool results separately, after the Worker verifies the OAuth token and current company membership. Each widget uses the standard MCP Apps bridge and receives the host's theme and safe-area insets.

| Ask | Expected widget |
| --- | --- |
| Show my five most recent orders in a table. | Orders table, with a control to sort the displayed page by total. |
| Chart my sales by month for the latest twelve months. | Sales chart, with a table view for the exact figures. |
| Open an order-entry form. Wait for me to submit it. | Order form, with customer, date and line items. |

The form opening tool performs no write. Clicking Submit invokes the existing authenticated `create_order` tool through the host. Retrying unchanged fields in the same form reuses the request ID. Clients without widget rendering still receive the tools' text and structured results.

## Verification

- Typecheck passed and all 36 local tests passed, including the tool-to-widget metadata and resource checks.
- The Orders widget rendered in both clients, and **Sort by highest total** worked. [ChatGPT screenshot](chatgpt.png) · [Claude screenshot](claude.png)
- The monthly Sales Chart rendered in both clients, and **Show as table** displayed the same amounts.
- The order form submitted a live test order. A read-only lookup in the same company confirmed exactly one matching order, **#97**, for Harbor Market on **2027-03-01**, totaling **$9.00 USD**.

- Install dependencies with `npm install` to update the step's lockfile. Run `npm run typecheck` and `npm test`. Both build the inline widgets before running.
- Provision the separate Step 09 D1, KV and Hyperdrive resources, branch the shared and enterprise Neon targets from Step 08, and seed the new Step 09 companies before live testing.
- In Claude web/Desktop and ChatGPT, check that the table and chart display the connected company's data, support keyboard navigation, and follow light and dark themes. Open the form without submitting, then submit a deliberate test order and confirm it appears in the same company's table. Check a valid but unknown customer or product ID to verify that the tool error is displayed.
- Save evidence of a widget rendering in each client. Record live results, differences between clients, and the deployment URL here after testing.

## Reflection

- I learned how an MCP tool links to a React widget and how the host sends the tool result into that widget.
- The hardest part was getting both clients to render the widgets. I updated the MCP Apps metadata, refreshed the connectors, and verified that the sort button and chart toggle worked in both clients.
- Next I want to learn how to package reusable instructions as MCP skills so the model can use the right workflow consistently.
