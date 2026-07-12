-- Lazy enrichment: engagement, jobs, AI budget ledger, summary status

ALTER TABLE "papers" ADD COLUMN IF NOT EXISTS "view_count" integer DEFAULT 0 NOT NULL;
ALTER TABLE "papers" ADD COLUMN IF NOT EXISTS "vote_score" integer DEFAULT 0 NOT NULL;
ALTER TABLE "papers" ALTER COLUMN "full_text_status" SET DEFAULT 'none';

ALTER TABLE "summaries" ADD COLUMN IF NOT EXISTS "status" text DEFAULT 'ready' NOT NULL;
ALTER TABLE "summaries" ADD COLUMN IF NOT EXISTS "model" text;
ALTER TABLE "summaries" ALTER COLUMN "tldr" SET DEFAULT '';
ALTER TABLE "summaries" ALTER COLUMN "summary" SET DEFAULT '';

CREATE TABLE IF NOT EXISTS "paper_votes" (
  "clerk_user_id" text NOT NULL,
  "paper_id" integer NOT NULL,
  "value" smallint DEFAULT 1 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "paper_votes_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action,
  CONSTRAINT "paper_votes_clerk_user_id_paper_id_pk" PRIMARY KEY("clerk_user_id","paper_id")
);

CREATE INDEX IF NOT EXISTS "paper_votes_paper_idx" ON "paper_votes" USING btree ("paper_id");

CREATE TABLE IF NOT EXISTS "enrichment_jobs" (
  "id" serial PRIMARY KEY NOT NULL,
  "paper_id" integer NOT NULL,
  "kind" text NOT NULL,
  "status" text DEFAULT 'queued' NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "locked_at" timestamp with time zone,
  "error" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "enrichment_jobs_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action
);

CREATE UNIQUE INDEX IF NOT EXISTS "enrichment_jobs_paper_kind_uniq" ON "enrichment_jobs" USING btree ("paper_id","kind");
CREATE INDEX IF NOT EXISTS "enrichment_jobs_status_idx" ON "enrichment_jobs" USING btree ("status");

CREATE TABLE IF NOT EXISTS "ai_usage" (
  "id" serial PRIMARY KEY NOT NULL,
  "kind" text NOT NULL,
  "paper_id" integer,
  "provider" text NOT NULL,
  "model" text NOT NULL,
  "estimated_cents" integer NOT NULL,
  "input_tokens" integer,
  "output_tokens" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "ai_usage_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE set null ON UPDATE no action
);

CREATE INDEX IF NOT EXISTS "ai_usage_created_idx" ON "ai_usage" USING btree ("created_at");

-- Existing summaries are ready; existing papers that already have text stay extracted.
UPDATE "summaries" SET "status" = 'ready' WHERE "status" IS NULL OR "status" = '';
UPDATE "papers" SET "full_text_status" = 'extracted'
  WHERE "full_text" IS NOT NULL AND length("full_text") > 0
    AND "full_text_status" IN ('abstract_fallback', 'none');
