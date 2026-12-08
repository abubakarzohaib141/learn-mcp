CREATE SCHEMA sales;

CREATE TABLE staging.demo_seeded (
  org_id text PRIMARY KEY
);

CREATE TABLE sales.customers (
  org_id text NOT NULL,
  customer_id integer NOT NULL CHECK (customer_id > 0),
  name text NOT NULL CHECK (name <> ''),
  email text NOT NULL CHECK (email <> ''),
  city text NOT NULL CHECK (city <> ''),
  PRIMARY KEY (org_id, customer_id),
  UNIQUE (org_id, email)
);

CREATE TABLE sales.categories (
  org_id text NOT NULL,
  category_id integer NOT NULL CHECK (category_id > 0),
  name text NOT NULL CHECK (name <> ''),
  PRIMARY KEY (org_id, category_id),
  UNIQUE (org_id, name)
);

CREATE TABLE sales.products (
  org_id text NOT NULL,
  product_id integer NOT NULL CHECK (product_id > 0),
  category_id integer NOT NULL,
  name text NOT NULL CHECK (name <> ''),
  catalog_price numeric(12,2) NOT NULL CHECK (catalog_price >= 0),
  PRIMARY KEY (org_id, product_id),
  FOREIGN KEY (org_id, category_id) REFERENCES sales.categories (org_id, category_id)
);

CREATE TABLE sales.orders (
  org_id text NOT NULL,
  order_id integer NOT NULL CHECK (order_id > 0),
  customer_id integer NOT NULL,
  sold_on date NOT NULL,
  PRIMARY KEY (org_id, order_id),
  FOREIGN KEY (org_id, customer_id) REFERENCES sales.customers (org_id, customer_id)
);

CREATE TABLE sales.order_items (
  org_id text NOT NULL,
  order_id integer NOT NULL,
  line_no integer NOT NULL CHECK (line_no > 0),
  product_id integer NOT NULL,
  quantity integer NOT NULL CHECK (quantity > 0),
  unit_price numeric(12,2) NOT NULL CHECK (unit_price >= 0),
  PRIMARY KEY (org_id, order_id, line_no),
  FOREIGN KEY (org_id, order_id) REFERENCES sales.orders (org_id, order_id),
  FOREIGN KEY (org_id, product_id) REFERENCES sales.products (org_id, product_id)
);

CREATE INDEX orders_by_date ON sales.orders (org_id, sold_on);

-- Use the most recent record for the demo customer's current profile.
INSERT INTO sales.customers
SELECT DISTINCT ON (org_id, customer_id) org_id, customer_id, customer_name, customer_email, city
FROM staging.orders_2nf
ORDER BY org_id, customer_id, sold_on DESC, order_id DESC;

INSERT INTO sales.categories
SELECT DISTINCT org_id, category_id, category_name FROM staging.order_items_2nf;

INSERT INTO sales.products
SELECT DISTINCT org_id, product_id, category_id, product_name, catalog_price
FROM staging.order_items_2nf;

INSERT INTO sales.orders
SELECT org_id, order_id, customer_id, sold_on FROM staging.orders_2nf;

INSERT INTO sales.order_items
SELECT org_id, order_id, line_no, product_id, quantity, unit_price
FROM staging.order_items_2nf;

