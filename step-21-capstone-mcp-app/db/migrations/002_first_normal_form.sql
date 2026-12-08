CREATE TABLE staging.sales_1nf (
  org_id text NOT NULL,
  order_id integer NOT NULL,
  line_no integer NOT NULL CHECK (line_no > 0),
  sold_on date NOT NULL,
  customer_id integer NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  city text NOT NULL,
  product_id integer NOT NULL,
  product_name text NOT NULL,
  category_id integer NOT NULL,
  category_name text NOT NULL,
  catalog_price numeric(12,2) NOT NULL CHECK (catalog_price >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (org_id, order_id, line_no)
);

INSERT INTO staging.sales_1nf
SELECT f.org_id, f.order_id, i.line_no, f.sold_on, f.customer_id,
       f.customer_name, f.customer_email, f.city, i.product_id, i.product_name,
       i.category_id, i.category_name, i.catalog_price, i.quantity, i.unit_price
FROM staging.flat_sales f
CROSS JOIN LATERAL jsonb_to_recordset(f.items) AS i(
  line_no integer, product_id integer, product_name text, category_id integer,
  category_name text, catalog_price numeric, quantity integer, unit_price numeric
);

