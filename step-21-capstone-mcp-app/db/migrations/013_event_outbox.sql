CREATE TABLE sales.event_outbox (
  org_id text NOT NULL,
  event_id uuid NOT NULL,
  user_id text NOT NULL,
  request_id uuid NOT NULL,
  event_name text NOT NULL CHECK (event_name IN ('order.created', 'sales.threshold_reached')),
  data jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  delivered_sequence bigint,
  PRIMARY KEY (org_id, event_id),
  UNIQUE (org_id, delivered_sequence)
);
ALTER TABLE sales.event_outbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.event_outbox FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sales.event_outbox
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE (delivered_sequence) ON sales.event_outbox TO stockroom_step06_connector;

