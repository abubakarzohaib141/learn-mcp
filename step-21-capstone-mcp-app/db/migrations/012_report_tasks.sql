ALTER TABLE sales.reports ADD COLUMN first_year integer;
ALTER TABLE sales.reports ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE sales.reports ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
GRANT UPDATE (updated_at) ON sales.reports TO stockroom_step06_connector;

