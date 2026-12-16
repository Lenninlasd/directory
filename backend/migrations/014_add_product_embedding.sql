-- add-directory-assistant, design D-1: the embedding of a published product's text and the model that computed it,
-- both empty until the embeddings command fills them (semantic-search spec, "Stored embeddings";
-- infrastructure spec, "Catalog storage").
-- Checked against Aurora PostgreSQL 17.11 (compatible with PostgreSQL 17.11) with pgvector 0.8.2: ADD COLUMN with no
-- value given fills existing rows with NULL and needs no table rewrite.
-- Nullable columns only, so the deployed backend keeps working (infrastructure spec, "Database migrations").
ALTER TABLE products
  ADD COLUMN embedding vector(1024) NULL,
  ADD COLUMN embedding_model TEXT NULL;
