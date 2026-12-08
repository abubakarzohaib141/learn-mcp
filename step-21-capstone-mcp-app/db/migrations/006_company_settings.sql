CREATE TABLE sales.company_settings (
  org_id text PRIMARY KEY,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  fiscal_year_start_month integer NOT NULL CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  sales_threshold numeric(12, 2) NOT NULL CHECK (sales_threshold >= 0)
);

ALTER TABLE sales.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.company_settings FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_scope ON sales.company_settings
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

REVOKE ALL ON sales.company_settings FROM PUBLIC;
REVOKE TRUNCATE ON sales.company_settings FROM CURRENT_USER;
GRANT SELECT, INSERT, UPDATE ON sales.company_settings TO stockroom_step06_connector;

