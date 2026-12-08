CREATE TABLE staging.orders_2nf (
  org_id text NOT NULL,
  order_id integer NOT NULL,
  sold_on date NOT NULL,
  customer_id integer NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  city text NOT NULL,
  PRIMARY KEY (org_id, order_id)
);

CREATE TABLE staging.order_items_2nf (
  org_id text NOT NULL,
  order_id integer NOT NULL,
  line_no integer NOT NULL,
  product_id integer NOT NULL,
  product_name text NOT NULL,
  category_id integer NOT NULL,
  category_name text NOT NULL,
  catalog_price numeric(12,2) NOT NULL,
  quantity integer NOT NULL,
  unit_price numeric(12,2) NOT NULL,
  PRIMARY KEY (org_id, order_id, line_no),
  FOREIGN KEY (org_id, order_id) REFERENCES staging.orders_2nf (org_id, order_id)
);

INSERT INTO staging.orders_2nf
SELECT DISTINCT org_id, order_id, sold_on, customer_id, customer_name, customer_email, city
FROM staging.sales_1nf;

INSERT INTO staging.order_items_2nf
SELECT org_id, order_id, line_no, product_id, product_name, category_id,
       category_name, catalog_price, quantity, unit_price
FROM staging.sales_1nf;

