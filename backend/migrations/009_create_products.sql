-- add-catalog-storage, design D-1, D-4, D-5, D-7, and D-9: the live catalog the public reads, one row per published product
-- (infrastructure spec, "Catalog storage"). It has no review columns: those stay in catalog_import_items.
-- Each row keeps its currency, so a price is read without a join to its import.
-- No key on (business_id, position): publishing deletes and inserts in one statement, whose parts run in no defined order (design D-7).
-- A new table that nothing reads yet, so the deployed backend keeps working (infrastructure spec, "Database migrations").
CREATE TABLE products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses (id),
  import_id UUID NOT NULL REFERENCES catalog_imports (id),
  position INTEGER NOT NULL,
  category TEXT NULL,
  name TEXT NOT NULL,
  variant TEXT NULL,
  price NUMERIC(12,2) NULL CHECK (price >= 0),
  price_note TEXT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'EUR')),
  description TEXT NULL,
  CHECK (price IS NULL OR price_note IS NULL)
);
