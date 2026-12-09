-- Give the capstone its own least-privilege database login. Keep the inherited
-- Step 6 login usable until Cloudflare Hyperdrive has been switched over.
DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'stockroom_step21_connector') THEN
    CREATE ROLE stockroom_step21_connector
      LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
  END IF;
END $$;

GRANT USAGE ON SCHEMA sales, staging, inventory, billing, stockroom_vector TO stockroom_step21_connector;
GRANT SELECT ON sales.customers, sales.categories, sales.products,
  sales.orders, sales.order_items, staging.flat_sales TO stockroom_step21_connector;
GRANT INSERT ON sales.orders, sales.order_items TO stockroom_step21_connector;
GRANT SELECT, INSERT, UPDATE ON sales.company_settings, sales.policy_documents,
  sales.company_playbooks TO stockroom_step21_connector;
GRANT SELECT, INSERT, DELETE ON sales.policy_passages TO stockroom_step21_connector;
GRANT SELECT, INSERT ON sales.imports TO stockroom_step21_connector;
GRANT SELECT, INSERT, UPDATE (status, reason) ON sales.import_rows TO stockroom_step21_connector;
GRANT SELECT, INSERT, UPDATE (status, summary, reason, updated_at)
  ON sales.reports TO stockroom_step21_connector;
GRANT SELECT, INSERT, UPDATE (delivered_sequence) ON sales.event_outbox TO stockroom_step21_connector;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA inventory, billing TO stockroom_step21_connector;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA inventory, billing TO stockroom_step21_connector;
