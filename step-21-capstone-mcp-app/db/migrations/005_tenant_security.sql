CREATE ROLE stockroom_step06_connector
  LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;

ALTER TABLE sales.orders
  ADD COLUMN request_id uuid,
  ADD COLUMN request_hash text,
  ADD CONSTRAINT orders_request_pair CHECK ((request_id IS NULL) = (request_hash IS NULL)),
  ADD CONSTRAINT orders_request_key UNIQUE (org_id, request_id);

-- Protect copied staging data as well as the five normalized sales tables.
DO $$
DECLARE
  relation regclass;
BEGIN
  FOR relation IN
    SELECT c.oid::regclass
    FROM pg_catalog.pg_class c
    JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname IN ('sales', 'staging') AND c.relkind = 'r'
  LOOP
    EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', relation);
    EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', relation);
    EXECUTE format(
      'CREATE POLICY tenant_scope ON %s FOR ALL TO PUBLIC
         USING (org_id = current_setting(''app.tenant_id'', true))
         WITH CHECK (org_id = current_setting(''app.tenant_id'', true))',
      relation
    );
  END LOOP;
END $$;

REVOKE ALL ON SCHEMA sales, staging FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA sales, staging FROM PUBLIC;
REVOKE USAGE ON SCHEMA public FROM PUBLIC;
REVOKE TRUNCATE ON ALL TABLES IN SCHEMA sales, staging FROM CURRENT_USER;

-- The Step 05 reader can be inherited when branching from its deployed database.
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'stockroom_reader') THEN
    REVOKE ALL ON ALL TABLES IN SCHEMA sales, staging FROM stockroom_reader;
    REVOKE USAGE ON SCHEMA sales, staging FROM stockroom_reader;
  END IF;
END $$;

GRANT USAGE ON SCHEMA sales, staging TO stockroom_step06_connector;
GRANT SELECT ON sales.customers, sales.categories, sales.products,
  sales.orders, sales.order_items, staging.flat_sales TO stockroom_step06_connector;
GRANT INSERT ON sales.orders, sales.order_items TO stockroom_step06_connector;

