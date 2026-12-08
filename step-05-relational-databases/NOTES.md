https://learn-mcp-step-05.abubakarbinzohaib.workers.dev/mcp

# Step 05 · Stockroom sales

Step 05 has its own D1 sign-in database. The Worker checks the signed token's company against the current D1 membership before serving MCP. The business queries run in Postgres with the company supplied as a query parameter. Step 06 adds database-enforced row-level security.

## Follow one order through the migrations

1. **Spreadsheet.** `001_flat_sales.sql` loads 96 synthetic USD orders across January–December 2026. Order 1 has two products grouped into one spreadsheet cell. Harbor Market's first row says Seattle while later rows say Portland.
2. **1NF.** `002_first_normal_form.sql` expands each product cell into rows with scalar columns. The line key is `(org_id, order_id, line_no)`. Order 1 now has two rows, each with its own quantity and sale price.
3. **2NF.** `003_second_normal_form.sql` moves dates and customer details into order headers. These values depend on the company and order, so the line number adds no information about them.
4. **3NF.** `004_third_normal_form.sql` gives customers, products, and categories their own keys. The demo picks the latest recorded city as the current customer city. It keeps `unit_price` on each line because the charged price belongs to that sale. Changing `catalog_price` therefore leaves historical revenue intact.

```mermaid
erDiagram
    CUSTOMERS ||--o{ ORDERS : places
    CATEGORIES ||--o{ PRODUCTS : classifies
    ORDERS ||--o{ ORDER_ITEMS : contains
    PRODUCTS ||--o{ ORDER_ITEMS : appears_on
    CUSTOMERS {
        text org_id PK
        int customer_id PK
        text city
    }
    ORDERS {
        text org_id PK, FK
        int order_id PK
        int customer_id FK
        date sold_on
    }
    CATEGORIES {
        text org_id PK
        int category_id PK
        text name
    }
    PRODUCTS {
        text org_id PK, FK
        int product_id PK
        int category_id FK
        numeric catalog_price
    }
    ORDER_ITEMS {
        text org_id PK, FK
        int order_id PK, FK
        int line_no PK
        int product_id FK
        int quantity
        numeric unit_price
    }
```

## Predict and verify the spreadsheet anomalies

- **Update.** Predict what happens when only one copy of a customer's city changes. `compare_designs` with `revenue_by_city` reports Seattle and Portland for the same customer and shows how the city totals move. The monthly totals agree because both queries count every line.
- **Insert.** A new customer with no order has no complete spreadsheet row. On a disposable branch, try recording only that customer's identity and city in the flat table. Its required order and item columns explain why the record belongs in `sales.customers`.
- **Delete.** A customer with only one remaining sale would lose their only customer profile if that sale were removed from the flat table. On a disposable branch, trace the rows first, then compare with the normalized customer record, which can exist without an order.

## Run and provision

- Use a Neon `step-05` branch and a child dev branch. Run `npm run db:migrate` with the target owner URL in `MIGRATION_DATABASE_URL`. Run it again to verify it reports no pending migrations. The runner records each migration and checksum in the same transaction as the SQL.
- Give a dedicated Postgres login `CONNECT` on the database, `USAGE` on `sales` and `staging`, and `SELECT` on the five `sales` tables and `staging.flat_sales`. Its credentials go in the Worker's `DATABASE_URL`, with TLS enabled. Use a credential with only the required grants and keep the migration owner URL out of the Worker.
- The remote D1 database `learn-mcp-step-05-auth` is bound as `AUTH_DB` in Wrangler and has its initial auth migration applied. Configure a fresh `BETTER_AUTH_SECRET` before deploying. Local values go in the ignored `.dev.vars`; deployed values go in Wrangler secrets.
- After creating a Step 05 test account, read its company ID from the Step 05 D1 `member` table. Run `npm run db:seed -- <company-id>` with the Postgres owner URL. This copies only the demo sales into the account's company and refuses to overwrite existing company data.
- Run `npm test` for the Worker suite and `npm run typecheck`. To test the actual SQL, point `TEST_DATABASE_URL` at a fresh, disposable local Postgres database named `step05_test_<suffix>` and run `npm run test:postgres`. The integration test creates its schema in that database. With the same URL set, `npm test` also exercises the authenticated schema tool against that database.

## Connector checks after deployment

- “Explain the Stockroom sales schema and show which keys keep orders and customers within a company.”
- “Show monthly revenue for 2026.”
- “Which products generated the most revenue in November 2026?”
- “Which customers spent the most in November 2026?”
- “Compare revenue by city and explain why the spreadsheet gave one customer two different cities.”

## Reflection

What I learned:
I learned how to turn a flat sales spreadsheet into 1NF, 2NF and 3NF tables while preserving historical order prices.

What was hard and how I got past it:
The hardest part was understanding which values belong to an order, customer or line item, so I followed one order through each migration and compared the normalized queries.

What I will learn next:
I will learn how Neon, transactions and row-level security protect these company-scoped tables in production.
