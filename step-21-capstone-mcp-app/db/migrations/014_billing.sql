CREATE SCHEMA IF NOT EXISTS billing;

CREATE TABLE billing.company_plans (
  org_id text PRIMARY KEY,
  plan text NOT NULL CHECK (plan IN ('free', 'pro', 'team')) DEFAULT 'free',
  status text NOT NULL CHECK (status IN ('active', 'past_due', 'canceled')) DEFAULT 'active',
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_start timestamptz,
  current_period_end timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE billing.company_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing.company_plans FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON billing.company_plans
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON billing.company_plans TO stockroom_step06_connector;

CREATE TABLE billing.usage_counters (
  org_id text NOT NULL,
  period text NOT NULL,
  calls integer NOT NULL DEFAULT 0 CHECK (calls >= 0),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, period)
);
ALTER TABLE billing.usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing.usage_counters FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON billing.usage_counters
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON billing.usage_counters TO stockroom_step06_connector;

CREATE TABLE billing.checkout_sessions (
  org_id text NOT NULL,
  session_id text NOT NULL,
  plan text NOT NULL CHECK (plan IN ('pro', 'team')),
  status text NOT NULL DEFAULT 'open',
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, session_id)
);
ALTER TABLE billing.checkout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing.checkout_sessions FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON billing.checkout_sessions
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT, UPDATE ON billing.checkout_sessions TO stockroom_step06_connector;

CREATE TABLE billing.processed_webhook_events (
  org_id text NOT NULL,
  event_id text PRIMARY KEY,
  event_type text NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE billing.processed_webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE billing.processed_webhook_events FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON billing.processed_webhook_events
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));
GRANT SELECT, INSERT ON billing.processed_webhook_events TO stockroom_step06_connector;

