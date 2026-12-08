CREATE TABLE sales.company_playbooks (
  org_id text PRIMARY KEY,
  monthly_target_usd integer NOT NULL CHECK (monthly_target_usd BETWEEN 0 AND 100000000),
  product_terms jsonb NOT NULL CHECK (jsonb_typeof(product_terms) = 'array' AND jsonb_array_length(product_terms) <= 8),
  sign_off_steps jsonb NOT NULL CHECK (jsonb_typeof(sign_off_steps) = 'array' AND jsonb_array_length(sign_off_steps) <= 8)
);

ALTER TABLE sales.company_playbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.company_playbooks FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sales.company_playbooks
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

REVOKE ALL ON sales.company_playbooks FROM PUBLIC;
REVOKE TRUNCATE ON sales.company_playbooks FROM CURRENT_USER;
GRANT SELECT, INSERT, UPDATE ON sales.company_playbooks TO stockroom_step06_connector;

