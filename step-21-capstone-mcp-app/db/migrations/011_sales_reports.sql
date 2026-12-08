CREATE TABLE sales.reports (
  org_id text NOT NULL,
  run_id uuid NOT NULL,
  user_id text NOT NULL,
  report_year integer NOT NULL,
  status text NOT NULL DEFAULT 'queued',
  summary jsonb,
  reason text,
  PRIMARY KEY (org_id, run_id)
);
ALTER TABLE sales.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.reports FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sales.reports
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE (status, summary, reason) ON sales.reports TO stockroom_step06_connector;

