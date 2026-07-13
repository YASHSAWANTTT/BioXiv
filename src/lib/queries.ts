import { db } from "@/db";
import { papers, summaries, tags, paperTags, bookmarks } from "@/db/schema";
import { and, desc, eq, inArray, sql, count } from "drizzle-orm";
import { CONTROLLED_TOPIC_SLUGS } from "@/lib/taxonomy";

export interface FeedFilters {
  page?: number;
  pageSize?: number;
  category?: string;
  tag?: string; // tag slug
  q?: string; // full-text search
  sort?: "hot" | "new";
}

export interface PaperCardData {
  id: number;
  doi: string;
  title: string;
  category: string;
  server: string;
  postedDate: Date | null;
  authors: string[];
  tldr: string | null;
  tags: { name: string; slug: string }[];
  citationCount: number | null;
  viewCount: number;
  voteScore: number;
  // Highlighted match context, present only on search results. Matched terms are
  // delimited by HL (rendered safely as <mark>, never as raw HTML).
  snippet?: string | null;
}

/**
 * Sentinel ts_headline places around matched terms. A private-use codepoint that
 * never occurs in real paper text, so we can split on it without escaping and
 * without colliding with document content. Rendered as <mark> in the UI.
 */
export const HL = "\\uE000";

export interface FeedResult {
  papers: PaperCardData[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

/**
 * Turn raw user input into a prefix tsquery so partial words match
 * ("neuro" finds "neuronal", "jens" finds "Jensen").
 * 1–2 tokens (typical name queries) use OR so "Jeffrey Jensen" still hits
 * papers that only list a matching surname.
 * Longer queries use AND so topic searches stay precise.
 */
function prefixTsQuery(q: string): string {
  const tokens = searchTokens(q).map((t) => `${t}:*`);
  if (tokens.length === 0) return "";
  return tokens.length <= 2 ? tokens.join(" | ") : tokens.join(" & ");
}

/** Alphanumeric tokens of length >= 2, lowercased. */
function searchTokens(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2);
}

/**
 * Substring fallback on author names only (case-insensitive).
 * Titles/abstracts are already covered by FTS + prefix matching.
 */
function substringMatchExpr(q: string) {
  const tokens = searchTokens(q);
  if (tokens.length === 0) return null;
  const parts = tokens.map(
    (t) => sql`${papers.authors}::text ILIKE ${`%${t}%`}`
  );
  return sql`(${sql.join(parts, sql` OR `)})`;
}

export async function getFeed(filters: FeedFilters = {}): Promise<FeedResult> {
  const page = Math.max(1, filters.page ?? 1);
  const pageSize = Math.min(50, Math.max(1, filters.pageSize ?? 12));
  const offset = (page - 1) * pageSize;

  const q = filters.q?.trim();
  const searching = !!q;

  // websearch: phrase/`-`/AND semantics for topic queries.
  // prefix: partial words; OR for short (name-like) queries, AND for longer topics.
  // substring: ILIKE on authors as a final safety net.
  const webQ = q ? sql`websearch_to_tsquery('english', ${q})` : null;
  const pq = q ? prefixTsQuery(q) : "";
  // 'simple' so author surnames aren't stemmed; works on english lexemes too.
  const preQ = pq ? sql`to_tsquery('simple', ${pq})` : null;
  const subQ = q ? substringMatchExpr(q) : null;

  const ftsParts = [];
  if (webQ) ftsParts.push(sql`${papers.searchVector} @@ ${webQ}`);
  if (preQ) ftsParts.push(sql`${papers.searchVector} @@ ${preQ}`);
  if (subQ) ftsParts.push(subQ);

  const matchExpr =
    ftsParts.length > 0 ? sql`(${sql.join(ftsParts, sql` OR `)})` : null;

  const rankExpr = sql<number>`greatest(
    ${webQ ? sql`ts_rank_cd(${papers.searchVector}, ${webQ})` : sql`0`},
    ${preQ ? sql`ts_rank_cd(${papers.searchVector}, ${preQ})` : sql`0`},
    ${subQ ? sql`CASE WHEN ${subQ} THEN 0.05 ELSE 0 END` : sql`0`}
  )`;

  // Snippet from the body (falling back to abstract), matched terms wrapped in
  // sentinels. Body is capped so ts_headline stays cheap on huge papers.
  const snippetExpr =
    webQ !== null
      ? sql<
          string | null
        >`ts_headline('english', left(coalesce(${papers.fullText}, ${papers.abstract}, ''), 40000), ${webQ}, ${`StartSel=${HL}, StopSel=${HL}, MaxFragments=2, MinWords=7, MaxWords=24, ShortWord=3, FragmentDelimiter= … `})`
      : sql<string | null>`null`;

  const conditions = [];
  if (filters.category) conditions.push(eq(papers.category, filters.category));
  if (matchExpr) conditions.push(matchExpr);

  // Tag filter requires a join to paper_tags/tags.
  let tagPaperIds: number[] | null = null;
  if (filters.tag) {
    const rows = await db
      .select({ paperId: paperTags.paperId })
      .from(paperTags)
      .innerJoin(tags, eq(paperTags.tagId, tags.id))
      .where(eq(tags.slug, filters.tag));
    tagPaperIds = rows.map((r) => r.paperId);
    if (tagPaperIds.length === 0) {
      return { papers: [], total: 0, page, pageSize, totalPages: 0 };
    }
    conditions.push(inArray(papers.id, tagPaperIds));
  }

  const sort = filters.sort === "new" ? "new" : "hot";
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ value: total }] = await db
    .select({ value: count() })
    .from(papers)
    .where(where);

  // Hot: engagement + has-summary boost + time decay (half-life ~7 days).
  const hotScore = sql<number>`(
    ln(1 + coalesce(${papers.viewCount}, 0))
    + 2 * coalesce(${papers.voteScore}, 0)
    + 0.5 * CASE WHEN ${summaries.status} = 'ready' THEN 1 ELSE 0 END
    + sqrt(coalesce(${papers.citationCount}, 0)::float)
    + 3 * (
      SELECT count(*)::float FROM bookmarks b WHERE b.paper_id = ${papers.id}
    )
  ) / power(1 + extract(epoch from (now() - coalesce(${papers.postedDate}, ${papers.createdAt}))) / 604800.0, 1.2)`;

  const rows = await db
    .select({
      id: papers.id,
      doi: papers.biorxivDoi,
      title: papers.title,
      category: papers.category,
      server: papers.server,
      postedDate: papers.postedDate,
      authors: papers.authors,
      tldr: summaries.tldr,
      citationCount: papers.citationCount,
      viewCount: papers.viewCount,
      voteScore: papers.voteScore,
      snippet: snippetExpr,
      summaryStatus: summaries.status,
    })
    .from(papers)
    .leftJoin(summaries, eq(summaries.paperId, papers.id))
    .where(where)
    .orderBy(
      ...(searching
        ? [desc(rankExpr), desc(papers.postedDate), desc(papers.id)]
        : sort === "new"
          ? [desc(papers.postedDate), desc(papers.id)]
          : [desc(hotScore), desc(papers.postedDate), desc(papers.id)])
    )
    .limit(pageSize)
    .offset(offset);

  const tagsByPaper = await getTagsForPapers(rows.map((r) => r.id));

  return {
    papers: rows.map((r) => ({
      id: r.id,
      doi: r.doi,
      title: r.title,
      category: r.category,
      server: r.server,
      postedDate: r.postedDate,
      authors: r.authors ?? [],
      // Only surface TL;DR when summary is ready (never pending/partial).
      tldr: r.summaryStatus === "ready" ? r.tldr : null,
      citationCount: r.citationCount,
      viewCount: r.viewCount ?? 0,
      voteScore: r.voteScore ?? 0,
      snippet: r.snippet,
      tags: tagsByPaper.get(r.id) ?? [],
    })),
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

async function getTagsForPapers(
  paperIds: number[]
): Promise<Map<number, { name: string; slug: string }[]>> {
  const map = new Map<number, { name: string; slug: string }[]>();
  if (paperIds.length === 0) return map;

  const rows = await db
    .select({
      paperId: paperTags.paperId,
      name: tags.name,
      slug: tags.slug,
    })
    .from(paperTags)
    .innerJoin(tags, eq(paperTags.tagId, tags.id))
    .where(
      and(
        inArray(paperTags.paperId, paperIds),
        inArray(tags.slug, Array.from(CONTROLLED_TOPIC_SLUGS))
      )
    );

  for (const row of rows) {
    const arr = map.get(row.paperId) ?? [];
    arr.push({ name: row.name, slug: row.slug });
    map.set(row.paperId, arr);
  }
  return map;
}

export interface PaperDetail {
  id: number;
  doi: string;
  title: string;
  abstract: string;
  category: string;
  server: string;
  authors: string[];
  postedDate: Date | null;
  pdfUrl: string | null;
  publishedDoi: string | null;
  publishedVenue: string | null;
  citationCount: number | null;
  viewCount: number;
  voteScore: number;
  fullTextStatus: string;
  hasFullText: boolean;
  summary: {
    tldr: string;
    summary: string;
    keyFindings: string[];
    model: string | null;
    status: string;
  } | null;
  tags: { name: string; slug: string }[];
}

export async function getPaperByDoi(doi: string): Promise<PaperDetail | null> {
  const [row] = await db
    .select()
    .from(papers)
    .leftJoin(summaries, eq(summaries.paperId, papers.id))
    .where(eq(papers.biorxivDoi, doi))
    .limit(1);

  if (!row) return null;

  const tagRows = await getTagsForPapers([row.papers.id]);
  const ready = row.summaries?.status === "ready";

  return {
    id: row.papers.id,
    doi: row.papers.biorxivDoi,
    title: row.papers.title,
    abstract: row.papers.abstract,
    category: row.papers.category,
    server: row.papers.server,
    authors: row.papers.authors ?? [],
    postedDate: row.papers.postedDate,
    pdfUrl: row.papers.pdfUrl,
    publishedDoi: row.papers.publishedDoi,
    publishedVenue: row.papers.publishedVenue,
    citationCount: row.papers.citationCount,
    viewCount: row.papers.viewCount ?? 0,
    voteScore: row.papers.voteScore ?? 0,
    fullTextStatus: row.papers.fullTextStatus,
    hasFullText:
      row.papers.fullTextStatus === "extracted" ||
      row.papers.fullTextStatus === "extracted_truncated",
    summary:
      ready && row.summaries
        ? {
            tldr: row.summaries.tldr,
            summary: row.summaries.summary,
            keyFindings: row.summaries.keyFindings ?? [],
            model: row.summaries.model,
            status: row.summaries.status,
          }
        : null,
    tags: tagRows.get(row.papers.id) ?? [],
  };
}

/** Full text (or abstract fallback) for the chat context. */
export async function getPaperContext(
  doi: string
): Promise<{ title: string; text: string } | null> {
  const [row] = await db
    .select({
      title: papers.title,
      fullText: papers.fullText,
      abstract: papers.abstract,
    })
    .from(papers)
    .where(eq(papers.biorxivDoi, doi))
    .limit(1);
  if (!row) return null;
  return { title: row.title, text: row.fullText || row.abstract || "" };
}

export async function getCategories(): Promise<
  { name: string; count: number }[]
> {
  const rows = await db
    .select({
      name: papers.category,
      count: count(papers.id),
    })
    .from(papers)
    .groupBy(papers.category)
    .orderBy(desc(count(papers.id)), papers.category);
  return rows.filter((r) => r.name);
}

/**
 * Popular controlled topics, optionally scoped to a bioRxiv/medRxiv subject.
 * Only returns tags from the controlled vocabulary so legacy free-form noise
 * never surfaces in the filter UI.
 */
export async function getPopularTags(
  limit = 8,
  category?: string
): Promise<{ name: string; slug: string; count: number }[]> {
  const conditions = [
    inArray(tags.slug, Array.from(CONTROLLED_TOPIC_SLUGS)),
  ];
  if (category) conditions.push(eq(papers.category, category));

  const rows = await db
    .select({
      name: tags.name,
      slug: tags.slug,
      count: count(paperTags.paperId),
    })
    .from(tags)
    .innerJoin(paperTags, eq(paperTags.tagId, tags.id))
    .innerJoin(papers, eq(papers.id, paperTags.paperId))
    .where(and(...conditions))
    .groupBy(tags.id, tags.name, tags.slug)
    .orderBy(desc(count(paperTags.paperId)))
    .limit(limit);
  return rows;
}

export async function getBookmarkedPapers(
  clerkUserId: string
): Promise<PaperCardData[]> {
  const rows = await db
    .select({
      id: papers.id,
      doi: papers.biorxivDoi,
      title: papers.title,
      category: papers.category,
      server: papers.server,
      postedDate: papers.postedDate,
      authors: papers.authors,
      tldr: summaries.tldr,
      citationCount: papers.citationCount,
      viewCount: papers.viewCount,
      voteScore: papers.voteScore,
      summaryStatus: summaries.status,
    })
    .from(bookmarks)
    .innerJoin(papers, eq(bookmarks.paperId, papers.id))
    .leftJoin(summaries, eq(summaries.paperId, papers.id))
    .where(eq(bookmarks.clerkUserId, clerkUserId))
    .orderBy(desc(bookmarks.createdAt));

  const tagsByPaper = await getTagsForPapers(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    doi: r.doi,
    title: r.title,
    category: r.category,
    server: r.server,
    postedDate: r.postedDate,
    authors: r.authors ?? [],
    tldr: r.summaryStatus === "ready" ? r.tldr : null,
    citationCount: r.citationCount,
    viewCount: r.viewCount ?? 0,
    voteScore: r.voteScore ?? 0,
    tags: tagsByPaper.get(r.id) ?? [],
  }));
}

export async function getBookmarkedPaperIds(
  clerkUserId: string,
  paperIds: number[]
): Promise<Set<number>> {
  if (paperIds.length === 0) return new Set();
  const rows = await db
    .select({ paperId: bookmarks.paperId })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.clerkUserId, clerkUserId),
        inArray(bookmarks.paperId, paperIds)
      )
    );
  return new Set(rows.map((r) => r.paperId));
}

export async function isBookmarked(
  clerkUserId: string,
  paperId: number
): Promise<boolean> {
  const rows = await db
    .select({ id: bookmarks.id })
    .from(bookmarks)
    .where(
      and(eq(bookmarks.clerkUserId, clerkUserId), eq(bookmarks.paperId, paperId))
    )
    .limit(1);
  return rows.length > 0;
}
