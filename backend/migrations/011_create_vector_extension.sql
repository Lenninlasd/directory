-- add-directory-assistant, design D-1: pgvector, for the embedding columns of 013 and 014 and the cosine distance
-- of the hybrid search (semantic-search spec, "Stored embeddings").
-- Checked against Aurora PostgreSQL 17.11 (compatible with PostgreSQL 17.11): its extension table lists pgvector 0.8.2,
-- and the vector type stores the 1024 dimensions of voyage-4.
-- An extension only, so the deployed backend keeps working (infrastructure spec, "Database migrations").
CREATE EXTENSION IF NOT EXISTS vector;
