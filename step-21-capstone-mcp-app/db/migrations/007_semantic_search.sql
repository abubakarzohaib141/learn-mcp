CREATE SCHEMA IF NOT EXISTS stockroom_vector;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA stockroom_vector;
GRANT USAGE ON SCHEMA stockroom_vector TO stockroom_step06_connector;

CREATE TABLE sales.policy_documents (
  org_id text NOT NULL,
  document_id text NOT NULL,
  PRIMARY KEY (org_id, document_id)
);

CREATE TABLE sales.policy_passages (
  org_id text NOT NULL,
  document_id text NOT NULL,
  line integer NOT NULL CHECK (line > 0),
  content text NOT NULL CHECK (length(content) BETWEEN 1 AND 1000),
  embedding stockroom_vector.vector(1024) NOT NULL,
  PRIMARY KEY (org_id, document_id, line),
  FOREIGN KEY (org_id, document_id) REFERENCES sales.policy_documents ON DELETE CASCADE
);

ALTER TABLE sales.policy_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.policy_documents FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sales.policy_documents
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

ALTER TABLE sales.policy_passages ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales.policy_passages FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON sales.policy_passages
  USING (org_id = current_setting('app.tenant_id', true))
  WITH CHECK (org_id = current_setting('app.tenant_id', true));

REVOKE ALL ON sales.policy_documents, sales.policy_passages FROM PUBLIC;
REVOKE TRUNCATE ON sales.policy_documents, sales.policy_passages FROM CURRENT_USER;
GRANT SELECT, INSERT, UPDATE ON sales.policy_documents TO stockroom_step06_connector;
GRANT SELECT, INSERT, DELETE ON sales.policy_passages TO stockroom_step06_connector;

ALTER TABLE sales.products ADD COLUMN description text NOT NULL DEFAULT '',
  ADD COLUMN description_embedding stockroom_vector.vector(1024);

-- Backfill existing catalog rows during this migration's transaction. RLS stays enabled.
ALTER TABLE sales.products NO FORCE ROW LEVEL SECURITY;
UPDATE sales.products SET description = CASE name
  WHEN 'Packing Tape' THEN 'Strong adhesive tape seals shipping cartons for transport.'
  WHEN 'Shipping Carton' THEN 'A corrugated cardboard box protects goods during shipping.'
  WHEN 'Shelf Bin' THEN 'An open-front bin organizes small parts on warehouse shelves.'
  WHEN 'Storage Tote' THEN 'An insulated storage tote helps keep packaged supplies cool in transit with cold packs.'
  WHEN 'Barcode Labels' THEN 'Adhesive labels carry scannable barcodes for stock tracking.'
  WHEN 'Receipt Rolls' THEN 'Thermal paper rolls fit checkout receipt printers.'
END WHERE name IN ('Packing Tape', 'Shipping Carton', 'Shelf Bin', 'Storage Tote', 'Barcode Labels', 'Receipt Rolls');
ALTER TABLE sales.products FORCE ROW LEVEL SECURITY;

