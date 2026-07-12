CREATE TABLE "bookmarks" (
	"id" serial PRIMARY KEY NOT NULL,
	"clerk_user_id" text NOT NULL,
	"paper_id" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "paper_tags" (
	"paper_id" integer NOT NULL,
	"tag_id" integer NOT NULL,
	CONSTRAINT "paper_tags_paper_id_tag_id_pk" PRIMARY KEY("paper_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "papers" (
	"id" serial PRIMARY KEY NOT NULL,
	"biorxiv_doi" text NOT NULL,
	"title" text NOT NULL,
	"abstract" text DEFAULT '' NOT NULL,
	"full_text" text,
	"full_text_status" text DEFAULT 'abstract_fallback' NOT NULL,
	"authors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"category" text DEFAULT 'Uncategorized' NOT NULL,
	"server" text DEFAULT 'biorxiv' NOT NULL,
	"posted_date" timestamp with time zone,
	"pdf_url" text,
	"published_doi" text,
	"citation_count" integer,
	"published_venue" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "summaries" (
	"id" serial PRIMARY KEY NOT NULL,
	"paper_id" integer NOT NULL,
	"tldr" text NOT NULL,
	"summary" text NOT NULL,
	"key_findings" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "bookmarks" ADD CONSTRAINT "bookmarks_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_tags" ADD CONSTRAINT "paper_tags_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "paper_tags" ADD CONSTRAINT "paper_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "summaries" ADD CONSTRAINT "summaries_paper_id_papers_id_fk" FOREIGN KEY ("paper_id") REFERENCES "public"."papers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "bookmarks_user_paper_uniq" ON "bookmarks" USING btree ("clerk_user_id","paper_id");--> statement-breakpoint
CREATE INDEX "bookmarks_user_idx" ON "bookmarks" USING btree ("clerk_user_id");--> statement-breakpoint
CREATE INDEX "paper_tags_tag_idx" ON "paper_tags" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "papers_biorxiv_doi_uniq" ON "papers" USING btree ("biorxiv_doi");--> statement-breakpoint
CREATE INDEX "papers_category_idx" ON "papers" USING btree ("category");--> statement-breakpoint
CREATE INDEX "papers_posted_date_idx" ON "papers" USING btree ("posted_date");--> statement-breakpoint
CREATE UNIQUE INDEX "summaries_paper_id_uniq" ON "summaries" USING btree ("paper_id");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_slug_uniq" ON "tags" USING btree ("slug");