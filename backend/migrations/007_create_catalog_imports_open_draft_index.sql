-- add-catalog-storage, design D-3: at most one open draft per business, enforced by the database
-- (infrastructure spec, "Catalog storage", scenario "One open draft per business").
-- A partial unique index: published and discarded imports of the same business are not limited.
-- On its own file, since runMigrations allows one statement per file (design D-2).
CREATE UNIQUE INDEX catalog_imports_one_open_draft ON catalog_imports (business_id) WHERE status = 'draft';
