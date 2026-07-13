/**
 * Thin client over the public bioRxiv / medRxiv details API.
 * Docs: https://api.biorxiv.org/  — details endpoint format:
 *   https://api.biorxiv.org/details/{server}/{start_date}/{end_date}/{cursor}
 * Returns metadata + abstract only (no full text).
 */

export type BiorxivServer = "biorxiv" | "medrxiv";

export interface BiorxivRecord {
  doi: string;
  title: string;
  authors: string; // API returns "Last, F.; …" — we upgrade to full names via Crossref
  author_corresponding: string;
  author_corresponding_institution: string;
  date: string; // YYYY-MM-DD
  version: string;
  type: string;
  license: string;
  category: string;
  jatsxml: string;
  abstract: string;
  published: string; // published DOI or "NA"
  server: string;
}

interface DetailsResponse {
  messages: { status: string; total?: number; count?: number }[];
  collection: BiorxivRecord[];
}

const BASE = "https://api.biorxiv.org/details";

/** Parse the semicolon-separated author string into a clean array. */
export function parseAuthors(authors: string): string[] {
  if (!authors) return [];
  return authors
    .split(";")
    .map((a) => a.trim())
    .filter(Boolean);
}

/** Construct the public PDF URL for a preprint version. */
export function pdfUrlFor(server: string, doi: string, version: string): string {
  // The API returns "medRxiv"/"bioRxiv" (camelCase); compare case-insensitively
  // so medRxiv papers get the medrxiv.org host instead of a 403 on biorxiv.org.
  const host =
    server.toLowerCase() === "medrxiv" ? "www.medrxiv.org" : "www.biorxiv.org";
  return `https://${host}/content/${doi}v${version || "1"}.full.pdf`;
}

async function fetchPage(
  server: BiorxivServer,
  start: string,
  end: string,
  cursor: number
): Promise<DetailsResponse> {
  const url = `${BASE}/${server}/${start}/${end}/${cursor}`;
  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    // Always fetch fresh — ingestion is scheduled, not per-request.
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`bioRxiv API ${res.status} for ${url}`);
  }
  return (await res.json()) as DetailsResponse;
}

/**
 * Fetch preprints from a server within a date range, paging through the cursor
 * until `limit` records are collected (or the collection is exhausted). Only the
 * latest version of each DOI is kept.
 */
export async function fetchPreprints(opts: {
  server: BiorxivServer;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
  limit?: number;
}): Promise<BiorxivRecord[]> {
  const { server, start, end, limit = 100 } = opts;
  const byDoi = new Map<string, BiorxivRecord>();
  let cursor = 0;

  // bioRxiv returns 100 records per page.
  while (byDoi.size < limit) {
    const page = await fetchPage(server, start, end, cursor);
    const records = page.collection ?? [];
    if (records.length === 0) break;

    for (const rec of records) {
      // Keep the highest version we see for a given DOI.
      const existing = byDoi.get(rec.doi);
      if (!existing || Number(rec.version) >= Number(existing.version)) {
        byDoi.set(rec.doi, rec);
      }
    }

    const total = page.messages?.[0]?.total ?? 0;
    cursor += records.length;
    if (total && cursor >= total) break;
  }

  return Array.from(byDoi.values()).slice(0, limit);
}

/**
 * Look up a single preprint by DOI. Tries bioRxiv first, then medRxiv.
 * Returns the highest version when multiple exist.
 */
export async function fetchPreprintByDoi(
  doi: string
): Promise<BiorxivRecord | null> {
  const clean = doi.replace(/^https?:\/\/doi\.org\//i, "").trim();
  if (!clean) return null;

  for (const server of ["biorxiv", "medrxiv"] as BiorxivServer[]) {
    // DOI contains a slash; leave it unencoded so the API path matches
    // https://api.biorxiv.org/details/{server}/{doi}
    const url = `${BASE}/${server}/${clean}`;
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!res.ok) continue;
      const page = (await res.json()) as DetailsResponse;
      const status = page.messages?.[0]?.status;
      if (status && status !== "ok") continue;
      const records = page.collection ?? [];
      if (records.length === 0) continue;

      let best = records[0]!;
      for (const rec of records.slice(1)) {
        if (Number(rec.version) >= Number(best.version)) best = rec;
      }
      return best;
    } catch {
      // try next server
    }
  }
  return null;
}

/** Format a Date as YYYY-MM-DD (UTC). */
export function ymd(d: Date): string {
  return d.toISOString().slice(0, 10);
}
