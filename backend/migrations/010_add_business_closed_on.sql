-- add-store-open-status, design D-1: the date a business is closed for the day; readers ignore any other date,
-- so the mark expires by itself (directory spec, "Business list API"; business-editing spec, "Closed today update").
-- Checked against Aurora PostgreSQL 17.11 (compatible with PostgreSQL 17.11): ADD COLUMN with no value given
-- fills existing rows with NULL and needs no table rewrite.
-- A nullable column only, so the deployed backend keeps working (infrastructure spec, "Database migrations").
ALTER TABLE businesses
  ADD COLUMN closed_on DATE NULL;
