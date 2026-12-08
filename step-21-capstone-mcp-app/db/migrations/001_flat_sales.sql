CREATE SCHEMA staging;

CREATE TABLE staging.flat_sales (
  org_id text NOT NULL,
  source_row integer NOT NULL,
  order_id integer NOT NULL,
  sold_on date NOT NULL,
  customer_id integer NOT NULL,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  city text NOT NULL,
  items jsonb NOT NULL CHECK (jsonb_typeof(items) = 'array' AND jsonb_array_length(items) > 0),
  PRIMARY KEY (org_id, source_row)
);

WITH customers(id, name, email, city) AS (
  VALUES (1, 'Harbor Market', 'orders@harbor.example', 'Portland'),
         (2, 'Cedar Supply', 'buying@cedar.example', 'Salem'),
         (3, 'Northline Retail', 'stock@northline.example', 'Bend'),
         (4, 'Summit Stores', 'orders@summit.example', 'Eugene')
), products(id, name, category_id, category_name, catalog_price) AS (
  VALUES (1, 'Packing Tape', 1, 'Packaging', 4.50),
         (2, 'Shipping Carton', 1, 'Packaging', 3.25),
         (3, 'Shelf Bin', 2, 'Storage', 12.50),
         (4, 'Storage Tote', 2, 'Storage', 28.00),
         (5, 'Barcode Labels', 3, 'Store Supplies', 9.00),
         (6, 'Receipt Rolls', 3, 'Store Supplies', 6.75)
)
INSERT INTO staging.flat_sales
SELECT 'stockroom-demo', n * 2 + batch.source_offset, n,
       DATE '2026-01-01' + ((n - 1) * 364 / 95),
       c.id, c.name, c.email,
       CASE WHEN n = 1 THEN 'Seattle' ELSE c.city END,
       batch.items
FROM generate_series(1, 96) AS series(n)
JOIN customers c ON c.id = 1 + (n - 1) % 4
CROSS JOIN LATERAL (
  SELECT CASE WHEN n % 12 = 1 THEN 0 ELSE line_no - 1 END AS source_offset,
         jsonb_agg(jsonb_build_object(
           'line_no', line_no,
           'product_id', p.id,
           'product_name', p.name,
           'category_id', p.category_id,
           'category_name', p.category_name,
           'catalog_price', p.catalog_price,
           'quantity', 2 + (n * line_no) % 17,
           'unit_price', CASE WHEN n % 8 = 0 THEN p.catalog_price - 0.50 ELSE p.catalog_price END
         ) ORDER BY line_no) AS items
  FROM generate_series(1, 2) AS lines(line_no)
  JOIN products p ON p.id = 1 + (n + line_no - 2) % 6
  GROUP BY 1
) batch;

