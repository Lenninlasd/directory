-- add-product-photos, design D-10: the stored name of a published product's photo, or NULL
-- (infrastructure spec, "Catalog storage"; business-catalog spec, "Photo upload" and "Public catalog"). The CHECK is
-- the form of PHOTO_NAME in backend/src/domain/photoName.ts, written with [.] so it does not depend on string settings.
-- Checked against Aurora PostgreSQL 17.11 (compatible with PostgreSQL 17.11), PostgreSQL 17 documentation of
-- ALTER TABLE and constraints: ADD COLUMN with no default fills existing rows with NULL and needs no table rewrite;
-- the CHECK scans the existing rows once, and a NULL satisfies it; `~` is case sensitive and accepts {64}.
-- A nullable column only, so the deployed backend keeps working (infrastructure spec, "Database migrations").
ALTER TABLE products
  ADD COLUMN photo TEXT NULL CHECK (photo ~ '^[0-9a-f]{64}[.](jpg|webp)$');
