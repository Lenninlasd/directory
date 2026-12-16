-- add-directory-assistant, design D-4: unaccent, so the word search and the category filter ignore accents
-- ("panaderia" finds "Panadería") (semantic-search spec, "Hybrid search").
-- Checked against Aurora PostgreSQL 17.11 (compatible with PostgreSQL 17.11): its extension table lists unaccent 1.1.
-- An extension only, so the deployed backend keeps working (infrastructure spec, "Database migrations").
CREATE EXTENSION IF NOT EXISTS unaccent;
