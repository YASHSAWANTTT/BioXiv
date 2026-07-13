import { db } from "@/db";
import { papers, summaries, tags, paperTags } from "@/db/schema";
import { eq, inArray } from "drizzle-orm";
import {
  fetchPreprints,
  fetchPreprintByDoi,
  parseAuthors,
  pdfUrlFor,
  ymd,
  type BiorxivRecord,
  type BiorxivServer,
} from "@/lib/biorxiv";
import { searchPreprintsByAuthor } from "@/lib/europepmc";
import { extractPdfText } from "@/lib/pdf";
import { enrichFromOpenAlex } from "@/lib/openalex";
import { fetchFullAuthorNames } from "@/lib/authors";
import { normalizeTopics } from "@/lib/taxonomy";
// summarizePaper is dynamically imported when --enrich-summary is set so the
// CLI ingest path does not pull in Next.js `server-only` modules.

export interface IngestOptions {
  servers?: BiorxivServer[];
  /** How many days back from today to fetch. */
  days?: number;
  /** Max new papers to process per server this run. */
  limitPerServer?: number;
  /**
   * Skip PDF download (default true for catalog-first ingest).
   * Set false only when you also want eager full-text at insert time.
   */
  skipPdf?: boolean;
  /**
   * Generate AI summary at ingest time (default false — lazy on paper open).
   */
  enrichSummary?: boolean;
  log?: (msg: string) => void;
}

export interface AuthorIngestOptions {
  authors: string[];
  /** Cap DOIs collected across all authors (default 500). */
  maxDois?: number;
  skipPdf?: boolean;
  enrichSummary?: boolean;
  log?: (msg: string) => void;
}

export interface IngestResult {
  fetched: number;
  inserted: number;
  skippedExisting: number;
  failed: number;
  fullTextExtracted: number;
  summarized: number;
}

type ProcessOpts = Pick<IngestOptions, "skipPdf" | "enrichSummary" | "log">;

function emptyResult(): IngestResult {
  return {
    fetched: 0,
    inserted: 0,
    skippedExisting: 0,
    failed: 0,
    fullTextExtracted: 0,
    summarized: 0,
  };
}

/**
 * Catalog-first ingest: metadata (+ optional OpenAlex) by default.
 * PDF extract and AI summaries are opt-in; normally they run as lazy sidecars.
 */
export async function runIngest(opts: IngestOptions = {}): Promise<IngestResult> {
  const {
    servers = ["biorxiv", "medrxiv"],
    days = 14,
    limitPerServer = 50,
    skipPdf = true,
    enrichSummary = false,
    log = () => {},
  } = opts;

  const end = new Date();
  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);
  const startStr = ymd(start);
  const endStr = ymd(end);

  const result = emptyResult();

  for (const server of servers) {
    log(`Fetching ${server} preprints ${startStr}..${endStr}`);
    let records;
    try {
      records = await fetchPreprints({
        server,
        start: startStr,
        end: endStr,
        limit: limitPerServer,
      });
    } catch (err) {
      log(`Failed to fetch from ${server}: ${(err as Error).message}`);
      continue;
    }
    await processRecords(records, result, { skipPdf, enrichSummary, log });
  }

  return result;
}

/**
 * Ingest all bioRxiv / medRxiv preprints for the given author names
 * (discovered via Europe PMC, then hydrated from the bioRxiv details API).
 */
export async function runAuthorIngest(
  opts: AuthorIngestOptions
): Promise<IngestResult> {
  const {
    authors,
    maxDois = 500,
    skipPdf = true,
    enrichSummary = false,
    log = () => {},
  } = opts;

  const result = emptyResult();
  const doiSet = new Map<string, string>(); // doi -> title (for logging)

  for (const author of authors) {
    log(`Searching Europe PMC for author: ${author}`);
    try {
      const hits = await searchPreprintsByAuthor(author, { max: maxDois });
      log(`  found ${hits.length} preprint DOI(s)`);
      for (const hit of hits) {
        if (!doiSet.has(hit.doi) && doiSet.size < maxDois) {
          doiSet.set(hit.doi, hit.title);
        }
      }
    } catch (err) {
      log(`  search failed: ${(err as Error).message}`);
    }
  }

  const dois = [...doiSet.keys()];
  log(`Resolving ${dois.length} unique DOI(s) via bioRxiv/medRxiv API`);

  const records: BiorxivRecord[] = [];
  for (const doi of dois) {
    try {
      const rec = await fetchPreprintByDoi(doi);
      if (!rec) {
        result.failed += 1;
        log(`! No bioRxiv/medRxiv record for ${doi}`);
        continue;
      }
      records.push(rec);
    } catch (err) {
      result.failed += 1;
      log(`! Failed lookup ${doi}: ${(err as Error).message}`);
    }
  }

  await processRecords(records, result, { skipPdf, enrichSummary, log });
  return result;
}

async function processRecords(
  records: BiorxivRecord[],
  result: IngestResult,
  opts: ProcessOpts
): Promise<void> {
  const { skipPdf = true, enrichSummary = false, log = () => {} } = opts;
  result.fetched += records.length;

  const dois = records.map((r) => r.doi);
  const existing =
    dois.length > 0
      ? await db
          .select({ doi: papers.biorxivDoi })
          .from(papers)
          .where(inArray(papers.biorxivDoi, dois))
      : [];
  const existingSet = new Set(existing.map((e) => e.doi));

  for (const rec of records) {
    if (existingSet.has(rec.doi)) {
      result.skippedExisting += 1;
      continue;
    }

    try {
      const server = (rec.server || "biorxiv").toLowerCase() as BiorxivServer;
      const pdfUrl = pdfUrlFor(server, rec.doi, rec.version);
      let fullText: string | null = null;
      let fullTextStatus = "none";

      if (!skipPdf) {
        const extracted = await extractPdfText(pdfUrl);
        if (extracted) {
          fullText = extracted.text;
          fullTextStatus = extracted.truncated
            ? "extracted_truncated"
            : "extracted";
          result.fullTextExtracted += 1;
        } else {
          fullTextStatus = "abstract_fallback";
        }
      }

      const enrich = await enrichFromOpenAlex(rec.published);
      // Prefer full "John W. Terbot II" names (Crossref/OpenAlex) over the
      // abbreviated "Terbot, J. W." string from the bioRxiv details API.
      const fullAuthors = await fetchFullAuthorNames(rec.doi);
      const authors = fullAuthors ?? parseAuthors(rec.authors);

      const [inserted] = await db
        .insert(papers)
        .values({
          biorxivDoi: rec.doi,
          title: rec.title,
          abstract: rec.abstract ?? "",
          fullText,
          fullTextStatus,
          authors,
          category: rec.category || "Uncategorized",
          server: server === "medrxiv" ? "medrxiv" : "biorxiv",
          postedDate: rec.date ? new Date(rec.date) : null,
          pdfUrl,
          publishedDoi:
            rec.published && rec.published.toUpperCase() !== "NA"
              ? rec.published
              : null,
          citationCount: enrich?.citationCount ?? null,
          publishedVenue: enrich?.publishedVenue ?? null,
        })
        .onConflictDoNothing({ target: papers.biorxivDoi })
        .returning({ id: papers.id });

      if (!inserted) {
        result.skippedExisting += 1;
        continue;
      }

      if (enrichSummary) {
        const { summarizePaper } = await import("@/lib/router");
        const gen = await summarizePaper(rec.title, rec.abstract, inserted.id);
        await db.insert(summaries).values({
          paperId: inserted.id,
          tldr: gen.tldr,
          summary: gen.summary,
          keyFindings: gen.keyFindings,
          status: "ready",
          model: gen.model,
        });
        await linkTags(inserted.id, gen.tags);
        result.summarized += 1;
      }

      result.inserted += 1;
      log(`+ ${rec.doi} — ${rec.title.slice(0, 70)}`);
    } catch (err) {
      result.failed += 1;
      log(`! Failed ${rec.doi}: ${(err as Error).message}`);
    }
  }
}

async function linkTags(paperId: number, tagNames: string[]): Promise<void> {
  const normalized = normalizeTopics(tagNames, 4);
  if (normalized.length === 0) return;

  const rows = normalized.map((t) => ({ name: t.name, slug: t.slug }));

  await db.insert(tags).values(rows).onConflictDoNothing({ target: tags.slug });

  const slugs = rows.map((r) => r.slug);
  const tagRows = await db
    .select({ id: tags.id, slug: tags.slug })
    .from(tags)
    .where(inArray(tags.slug, slugs));

  if (tagRows.length === 0) return;

  await db
    .insert(paperTags)
    .values(tagRows.map((t) => ({ paperId, tagId: t.id })))
    .onConflictDoNothing();
}

export async function paperExists(doi: string): Promise<boolean> {
  const rows = await db
    .select({ id: papers.id })
    .from(papers)
    .where(eq(papers.biorxivDoi, doi))
    .limit(1);
  return rows.length > 0;
}
