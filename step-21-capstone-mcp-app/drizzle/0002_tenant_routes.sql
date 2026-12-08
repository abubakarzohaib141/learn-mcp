CREATE TABLE tenants (
  org_id text PRIMARY KEY REFERENCES organization(id) ON DELETE CASCADE,
  tier text NOT NULL,
  database_binding text NOT NULL,
  CHECK (
    (tier = 'shared' AND database_binding = 'HYPERDRIVE')
    OR
    (tier = 'enterprise' AND database_binding = 'HYPERDRIVE_ENTERPRISE')
  )
);

CREATE UNIQUE INDEX tenants_dedicated_binding_unique
  ON tenants (database_binding) WHERE tier = 'enterprise';

INSERT INTO tenants (org_id, tier, database_binding)
SELECT id, 'shared', 'HYPERDRIVE' FROM organization;

CREATE TRIGGER organization_register_shared_tenant
AFTER INSERT ON organization
BEGIN
  INSERT INTO tenants (org_id, tier, database_binding)
  VALUES (NEW.id, 'shared', 'HYPERDRIVE');
END;

