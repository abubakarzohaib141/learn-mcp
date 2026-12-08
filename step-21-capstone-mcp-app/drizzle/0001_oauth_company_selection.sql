CREATE UNIQUE INDEX member_organization_user_unique ON member (organization_id, user_id);

CREATE TABLE oauth_company_selection (
  session_id text NOT NULL REFERENCES session(id) ON DELETE CASCADE,
  request_key text NOT NULL,
  org_id text NOT NULL REFERENCES organization(id) ON DELETE CASCADE,
  expires_at integer NOT NULL,
  PRIMARY KEY (session_id, request_key)
);

CREATE INDEX oauth_company_selection_expiry ON oauth_company_selection(expires_at);

