CREATE SCHEMA IF NOT EXISTS inventory;
CREATE TABLE inventory.products (
  org_id text NOT NULL, product_id integer GENERATED ALWAYS AS IDENTITY,
  sku text NOT NULL, name text NOT NULL, reorder_point integer NOT NULL DEFAULT 0 CHECK (reorder_point >= 0),
  unit_cost numeric(12,2) NOT NULL DEFAULT 0 CHECK (unit_cost >= 0),
  PRIMARY KEY (org_id, product_id), UNIQUE (org_id, sku)
);
CREATE TABLE inventory.suppliers (
  org_id text NOT NULL, supplier_id integer GENERATED ALWAYS AS IDENTITY,
  name text NOT NULL, email text NOT NULL, lead_days integer NOT NULL DEFAULT 7 CHECK (lead_days >= 0),
  PRIMARY KEY (org_id, supplier_id), UNIQUE (org_id, email)
);
CREATE TABLE inventory.stock_movements (
  org_id text NOT NULL, movement_id bigint GENERATED ALWAYS AS IDENTITY,
  product_id integer NOT NULL, quantity integer NOT NULL CHECK (quantity <> 0), reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (org_id, movement_id),
  FOREIGN KEY (org_id, product_id) REFERENCES inventory.products(org_id, product_id)
);
CREATE TABLE inventory.purchase_orders (
  org_id text NOT NULL, po_id bigint GENERATED ALWAYS AS IDENTITY,
  supplier_id integer NOT NULL, status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending','approved','sent','received','canceled')),
  created_by text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (org_id, po_id), FOREIGN KEY (org_id, supplier_id) REFERENCES inventory.suppliers(org_id, supplier_id)
);
CREATE TABLE inventory.purchase_order_items (
  org_id text NOT NULL, po_id bigint NOT NULL, line_no integer NOT NULL,
  product_id integer NOT NULL, quantity integer NOT NULL CHECK (quantity > 0), unit_cost numeric(12,2) NOT NULL CHECK (unit_cost >= 0),
  PRIMARY KEY (org_id, po_id, line_no),
  FOREIGN KEY (org_id, po_id) REFERENCES inventory.purchase_orders(org_id, po_id) ON DELETE CASCADE,
  FOREIGN KEY (org_id, product_id) REFERENCES inventory.products(org_id, product_id)
);
CREATE INDEX inventory_stock_product ON inventory.stock_movements (org_id, product_id, created_at DESC);
ALTER TABLE inventory.products ENABLE ROW LEVEL SECURITY; ALTER TABLE inventory.products FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory.suppliers ENABLE ROW LEVEL SECURITY; ALTER TABLE inventory.suppliers FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory.stock_movements ENABLE ROW LEVEL SECURITY; ALTER TABLE inventory.stock_movements FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory.purchase_orders ENABLE ROW LEVEL SECURITY; ALTER TABLE inventory.purchase_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE inventory.purchase_order_items ENABLE ROW LEVEL SECURITY; ALTER TABLE inventory.purchase_order_items FORCE ROW LEVEL SECURITY;
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['products','suppliers','stock_movements','purchase_orders','purchase_order_items'] LOOP
  EXECUTE format('CREATE POLICY tenant_scope ON inventory.%I USING (org_id = current_setting(''app.tenant_id'', true)) WITH CHECK (org_id = current_setting(''app.tenant_id'', true))', t);
END LOOP; END $$;
GRANT USAGE ON SCHEMA inventory TO stockroom_step06_connector;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA inventory TO stockroom_step06_connector;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA inventory TO stockroom_step06_connector;
