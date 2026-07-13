/**
 * Europe PMC search — used to find bioRxiv / medRxiv DOIs by author name.
 * Docs: https://europepmc.org/RestfulWebService
 */

export interface AuthorPreprintHit {
  doi: string;
  title: string;
  publicationDate: string | null;
}

interface EuropePmcResult {
  doi?: string;
  title?: string;
  firstPublicationDate?: string;
  journalTitle?: string;
  bookOrReportDetails?: { publisher?: string };
}

interface EuropePmcSearchResponse {
  hitCount?: number;
  resultList?: { result?: EuropePmcResult[] };
}

const SEARCH_URL = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";

/** Drop middle initials so "Jeffrey D. Jensen" also matches "Jeffrey Jensen". */
export function authorNameVariants(name: string): string[] {
  const trimmed = name.trim().replace(/\s+/g, " ");
  if (!trimmed) return [];
  const variants = new Set<string>([trimmed]);
  // Drop single-letter initials ("D." / "D") so "Jeffrey D. Jensen" → "Jeffrey Jensen"
  const withoutInitials = trimmed
    .split(/\s+/)
    .filter((tok) => !/^[A-Za-z]\.?$/.test(tok))
    .join(" ");
  if (withoutInitials && withoutInitials !== trimmed) {
    variants.add(withoutInitials);
  }
  return [...variants];
}

async function searchPage(
  query: string,
  page: number,
  pageSize: number
): Promise<EuropePmcSearchResponse> {
  const params = new URLSearchParams({
    query,
    format: "json",
    pageSize: String(pageSize),
    page: String(page),
  });
  const res = await fetch(`${SEARCH_URL}?${params}`, {
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error(`Europe PMC ${res.status} for ${query}`);
  }
  return (await res.json()) as EuropePmcSearchResponse;
}

/**
 * Find bioRxiv / medRxiv preprint DOIs for an author name (and name variants).
 */
export async function searchPreprintsByAuthor(
  authorName: string,
  opts: { max?: number } = {}
): Promise<AuthorPreprintHit[]> {
  const max = opts.max ?? 500;
  const byDoi = new Map<string, AuthorPreprintHit>();

  for (const variant of authorNameVariants(authorName)) {
    const query = `AUTH:"${variant}" AND (PUBLISHER:"bioRxiv" OR PUBLISHER:"medRxiv")`;
    let page = 1;
    const pageSize = 100;

    while (byDoi.size < max) {
      const data = await searchPage(query, page, pageSize);
      const results = data.resultList?.result ?? [];
      if (results.length === 0) break;

      for (const r of results) {
        const doi = r.doi?.trim();
        if (!doi || byDoi.has(doi)) continue;
        byDoi.set(doi, {
          doi,
          title: r.title ?? "",
          publicationDate: r.firstPublicationDate ?? null,
        });
        if (byDoi.size >= max) break;
      }

      const hitCount = data.hitCount ?? 0;
      if (page * pageSize >= hitCount) break;
      page += 1;
    }
  }

  return [...byDoi.values()];
}
