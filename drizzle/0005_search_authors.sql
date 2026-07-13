-- Include author names in full-text search (weight A, simple dictionary so
-- surnames aren't stemmed away). Rebuild the generated column + GIN index.

DROP INDEX IF EXISTS "papers_search_idx";
--> statement-breakpoint
ALTER TABLE "papers" DROP COLUMN IF EXISTS "search_vector";
--> statement-breakpoint
ALTER TABLE "papers" ADD COLUMN "search_vector" tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('english', coalesce(title, '')), 'A')
  || setweight(to_tsvector('simple', coalesce(regexp_replace(authors::text, '["\[\]]', '', 'g'), '')), 'A')
  || setweight(to_tsvector('english', coalesce(abstract, '')), 'B')
  || setweight(to_tsvector('english', left(coalesce(full_text, ''), 600000)), 'C')
) STORED;
--> statement-breakpoint
CREATE INDEX "papers_search_idx" ON "papers" USING gin ("search_vector");
