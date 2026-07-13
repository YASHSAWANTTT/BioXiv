import {
  pgTable,
  serial,
  text,
  timestamp,
  integer,
  smallint,
  jsonb,
  primaryKey,
  index,
  uniqueIndex,
  customType,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";

/** Postgres full-text search type. We never read the raw value, only match/rank on it. */
const tsvector = customType<{ data: string }>({
  dataType() {
    return "tsvector";
  },
});

/**
 * A bioRxiv / medRxiv preprint.
 * Catalog ingest stores metadata only; full_text and summaries are lazy sidecars.
 * full_text_status: none | pending | extracted | extracted_truncated | abstract_fallback | failed
 */
export const papers = pgTable(
  "papers",
  {
    id: serial("id").primaryKey(),
    biorxivDoi: text("biorxiv_doi").notNull(),
    title: text("title").notNull(),
    abstract: text("abstract").notNull().default(""),
    fullText: text("full_text"),
    fullTextStatus: text("full_text_status").notNull().default("none"),
    authors: jsonb("authors").$type<string[]>().notNull().default([]),
    category: text("category").notNull().default("Uncategorized"),
    server: text("server").notNull().default("biorxiv"), // biorxiv | medrxiv
    postedDate: timestamp("posted_date", { withTimezone: true }),
    pdfUrl: text("pdf_url"),
    publishedDoi: text("published_doi"),
    citationCount: integer("citation_count"),
    publishedVenue: text("published_venue"),
    viewCount: integer("view_count").notNull().default(0),
    voteScore: integer("vote_score").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    searchVector: tsvector("search_vector").generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('simple', coalesce(regexp_replace(authors::text, '["\[\]]', '', 'g'), '')), 'A') || setweight(to_tsvector('english', coalesce(abstract, '')), 'B') || setweight(to_tsvector('english', left(coalesce(full_text, ''), 600000)), 'C')`
    ),
  },
  (t) => [
    uniqueIndex("papers_biorxiv_doi_uniq").on(t.biorxivDoi),
    index("papers_category_idx").on(t.category),
    index("papers_posted_date_idx").on(t.postedDate),
    index("papers_search_idx").using("gin", t.searchVector),
  ]
);

/**
 * One AI-generated summary per paper.
 * status: pending | ready | failed
 */
export const summaries = pgTable(
  "summaries",
  {
    id: serial("id").primaryKey(),
    paperId: integer("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    tldr: text("tldr").notNull().default(""),
    summary: text("summary").notNull().default(""),
    keyFindings: jsonb("key_findings").$type<string[]>().notNull().default([]),
    status: text("status").notNull().default("ready"),
    model: text("model"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("summaries_paper_id_uniq").on(t.paperId)]
);

/** LLM-generated topic tags, deduped globally by slug. */
export const tags = pgTable(
  "tags",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
  },
  (t) => [uniqueIndex("tags_slug_uniq").on(t.slug)]
);

export const paperTags = pgTable(
  "paper_tags",
  {
    paperId: integer("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    tagId: integer("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.paperId, t.tagId] }),
    index("paper_tags_tag_idx").on(t.tagId),
  ]
);

export const bookmarks = pgTable(
  "bookmarks",
  {
    id: serial("id").primaryKey(),
    clerkUserId: text("clerk_user_id").notNull(),
    paperId: integer("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("bookmarks_user_paper_uniq").on(t.clerkUserId, t.paperId),
    index("bookmarks_user_idx").on(t.clerkUserId),
  ]
);

/** Upvotes (+1). Toggle removes the row. */
export const paperVotes = pgTable(
  "paper_votes",
  {
    clerkUserId: text("clerk_user_id").notNull(),
    paperId: integer("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    value: smallint("value").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.clerkUserId, t.paperId] }),
    index("paper_votes_paper_idx").on(t.paperId),
  ]
);

/**
 * Async sidecar jobs. kind: summary | full_text
 * status: queued | running | done | failed
 */
export const enrichmentJobs = pgTable(
  "enrichment_jobs",
  {
    id: serial("id").primaryKey(),
    paperId: integer("paper_id")
      .notNull()
      .references(() => papers.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    status: text("status").notNull().default("queued"),
    attempts: integer("attempts").notNull().default(0),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("enrichment_jobs_paper_kind_uniq").on(t.paperId, t.kind),
    index("enrichment_jobs_status_idx").on(t.status),
  ]
);

/** Multi-provider spend ledger for the hard AI budget cap. */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: serial("id").primaryKey(),
    kind: text("kind").notNull(), // summary | chat | chat_complex
    paperId: integer("paper_id").references(() => papers.id, {
      onDelete: "set null",
    }),
    provider: text("provider").notNull(), // deepseek | anthropic
    model: text("model").notNull(),
    estimatedCents: integer("estimated_cents").notNull(),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("ai_usage_created_idx").on(t.createdAt)]
);

/**
 * Hard chat quota: questions per signed-in user (lifetime, site-wide).
 * questionsUsed increments until it hits the configured limit.
 */
export const chatQuota = pgTable("chat_quota", {
  clerkUserId: text("clerk_user_id").primaryKey(),
  paperId: integer("paper_id").references(() => papers.id, {
    onDelete: "set null",
  }),
  questionsUsed: integer("questions_used").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Live-editable app settings. DB value overrides env when present.
 * Keys: ai_budget_cents, ai_chat_reserve_cents, ai_daily_summary_cap,
 * ai_daily_sonnet_cap, chat_questions_per_user
 */
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/**
 * Per-user preferences, keyed on the Clerk user id. `subscriptionTier` is a
 * placeholder for future billing (everyone is "free" today).
 */
export const userSettings = pgTable("user_settings", {
  clerkUserId: text("clerk_user_id").primaryKey(),
  citationFormat: text("citation_format").notNull().default("apa"),
  subscriptionTier: text("subscription_tier").notNull().default("free"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const papersRelations = relations(papers, ({ one, many }) => ({
  summary: one(summaries, {
    fields: [papers.id],
    references: [summaries.paperId],
  }),
  paperTags: many(paperTags),
  votes: many(paperVotes),
}));

export const summariesRelations = relations(summaries, ({ one }) => ({
  paper: one(papers, { fields: [summaries.paperId], references: [papers.id] }),
}));

export const tagsRelations = relations(tags, ({ many }) => ({
  paperTags: many(paperTags),
}));

export const paperTagsRelations = relations(paperTags, ({ one }) => ({
  paper: one(papers, { fields: [paperTags.paperId], references: [papers.id] }),
  tag: one(tags, { fields: [paperTags.tagId], references: [tags.id] }),
}));

export const paperVotesRelations = relations(paperVotes, ({ one }) => ({
  paper: one(papers, { fields: [paperVotes.paperId], references: [papers.id] }),
}));

export type Paper = typeof papers.$inferSelect;
export type Summary = typeof summaries.$inferSelect;
export type Tag = typeof tags.$inferSelect;
