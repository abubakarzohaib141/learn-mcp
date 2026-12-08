CREATE TABLE sales.imports (
  org_id text NOT NULL,
  import_id uuid NOT NULL,
  user_id text NOT NULL,
  input_hash text NOT NULL,
  PRIMARY KEY (org_id, import_id)
);

CREATE TABLE sales.import_rows (
  org_id text NOT NULL,
  import_id uuid NOT NULL,
  row_no integer NOT NULL CHECK (row_no > 0),
  cells text NOT NULL,
  order_request_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'done', 'failed', 'refused')),
  reason text,
  PRIMARY KEY (org_id, import_id, row_no),
  FOREIGN KEY (org_id, import_id) REFERENCES sales.imports (org_id, import_id)
);

ALTER TABLE sales.imports ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.imports FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sales.imports
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
ALTER TABLE sales.import_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.import_rows FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sales.import_rows
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
REVOKE TRUNCATE ON sales.imports, sales.import_rows FROM CURRENT_USER;
GRANT SELECT, INSERT ON sales.imports TO stockroom_step06_connector;
GRANT SELECT, INSERT, UPDATE (status, reason) ON sales.import_rows TO stockroom_step06_connector;

