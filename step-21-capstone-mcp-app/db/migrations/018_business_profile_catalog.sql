CREATE TABLE inventory.business_profiles (
  org_id text PRIMARY KEY,
  business_name text NOT NULL CHECK (length(business_name) BETWEEN 1 AND 200),
  business_type text NOT NULL CHECK (length(business_type) BETWEEN 1 AND 100),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  facebook_page text NOT NULL CHECK (facebook_page ~ '^https://')
);

ALTER TABLE inventory.business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory.business_profiles FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON inventory.business_profiles
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE ALL ON inventory.business_profiles FROM PUBLIC;
GRANT USAGE ON SCHEMA inventory TO stockroom_step21_connector;
GRANT SELECT, INSERT, UPDATE ON inventory.business_profiles TO stockroom_step21_connector;

ALTER TABLE inventory.products
  ADD COLUMN category text NOT NULL DEFAULT '',
  ADD COLUMN weight_gm integer CHECK (weight_gm IS NULL OR weight_gm > 0),
  ADD COLUMN selling_price numeric(12,2) CHECK (selling_price IS NULL OR selling_price >= 0);
