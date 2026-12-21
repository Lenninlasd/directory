-- add-store-slugs, design D-1: the optional store name of a business, or NULL (business-catalog spec, "Store name";
-- directory spec, "Store page address"). The CHECK repeats STORE_NAME_FORM and STORE_NAME_PERIODS of
-- backend/src/domain/storeName.ts, in small letters only, written with [.] so it does not depend on string settings.
-- Checked against Neon PostgreSQL 18.7 and the PostgreSQL 18 documentation of ALTER TABLE, Constraints, and POSIX
-- regular expressions: ADD COLUMN with no default fills existing rows with NULL and needs no table rewrite; UNIQUE
-- treats NULL values as distinct unless NULLS NOT DISTINCT is given, so every business without a name fits; the
-- CHECK scans the existing rows once, and a NULL satisfies it; `~` and `!~` are case sensitive and accept {1,30}.
-- A nullable column only, so the deployed backend keeps working (infrastructure spec, "Database migrations").
ALTER TABLE businesses
  ADD COLUMN store_name TEXT NULL UNIQUE
  CHECK (store_name ~ '^[a-z0-9._]{1,30}$' AND store_name !~ '^[.]|[.]$|[.][.]');
