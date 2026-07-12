CREATE TABLE IF NOT EXISTS "chat_quota" (
  "clerk_user_id" text PRIMARY KEY NOT NULL,
  "paper_id" integer,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "chat_quota_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE set null ON UPDATE no action
);
