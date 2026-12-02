-- add-catalog-storage, design D-1 and D-4 to D-6: the staging table, one row per product under review
-- (infrastructure spec, "Catalog storage"). Its rows stay after publishing, as the record of what was reviewed.
-- price_text, excluded, and edited are review columns that never reach products. The currency is the import's.
-- NUMERIC(12,2) rounds a third decimal instead of refusing it, so the code must refuse it first (design, task 1.1).
-- A new table that nothing reads yet, so the deployed backend keeps working (infrastructure spec, "Database migrations").
CREATE TABLE catalog_import_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  import_id UUID NOT NULL REFERENCES catalog_imports (id),
  position INTEGER NOT NULL CHECK (position >= 0),
  category TEXT NULL,
  name TEXT NOT NULL,
  variant TEXT NULL,
  price_text TEXT NULL,
  price NUMERIC(12,2) NULL CHECK (price >= 0),
  price_note TEXT NULL,
  description TEXT NULL,
  excluded BOOLEAN NOT NULL DEFAULT false,
  edited BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (import_id, position),
  CHECK (price IS NULL OR price_note IS NULL)
);
