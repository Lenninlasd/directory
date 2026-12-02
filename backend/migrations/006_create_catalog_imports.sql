-- add-catalog-storage, design D-1, D-4, and D-8 to D-10: one row per imported or promoted menu
-- (infrastructure spec, "Catalog storage"). It keeps the menu's kind and SHA-256, never the menu file.
-- content_sha256 is the fingerprint of the published catalog, required once an import is published.
-- promoted_from is the dev import a prod import was copied from: not a foreign key, since that row is in another database.
-- A new table that nothing reads yet, so the deployed backend keeps working (infrastructure spec, "Database migrations").
CREATE TABLE catalog_imports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id UUID NOT NULL REFERENCES businesses (id),
  status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'discarded')),
  source_kind TEXT NOT NULL CHECK (source_kind IN ('pdf', 'image', 'text')),
  source_sha256 TEXT NOT NULL CHECK (source_sha256 ~ '^[0-9a-f]{64}$'),
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  currency TEXT NOT NULL CHECK (currency IN ('COP', 'EUR')),
  revision INTEGER NOT NULL DEFAULT 0,
  content_sha256 TEXT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  promoted_from UUID NULL,
  imported_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TIMESTAMPTZ NULL,
  CHECK (status <> 'published' OR content_sha256 IS NOT NULL)
);
