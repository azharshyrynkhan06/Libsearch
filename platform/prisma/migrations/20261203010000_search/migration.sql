CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "Book_title_trgm" ON "Book" USING GIN (lower("title") gin_trgm_ops);
CREATE INDEX "Book_author_trgm" ON "Book" USING GIN (lower("author") gin_trgm_ops);
