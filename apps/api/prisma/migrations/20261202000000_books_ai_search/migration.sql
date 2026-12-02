-- Phân hệ F: Hybrid Search (pgvector + pg_trgm) cho đầu sách.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

ALTER TABLE books ADD COLUMN IF NOT EXISTS embedding vector(768);

CREATE INDEX IF NOT EXISTS books_embedding_hnsw_idx
  ON books USING hnsw (embedding vector_cosine_ops);

-- Hỗ trợ similarity(title, q) nhanh hơn.
CREATE INDEX IF NOT EXISTS books_title_trgm_idx
  ON books USING gin (title gin_trgm_ops);
