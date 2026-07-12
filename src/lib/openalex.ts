/**
 * Optional enrichment via OpenAlex (free, no key). Given a published DOI, pull
 * the citation count and the venue it was published in. Never throws — returns
 * null on any failure so ingestion is never blocked by enrichment.
 */

export interface OpenAlexEnrichment {
  citationCount: number | null;
  publishedVenue: string | null;
}

export async function enrichFromOpenAlex(
  publishedDoi: string
): Promise<OpenAlexEnrichment | null> {
  if (!publishedDoi || publishedDoi.toUpperCase() === "NA") return null;

  try {
    const clean = publishedDoi.replace(/^https?:\/\/doi\.org\//i, "");
    const url = `https://api.openalex.org/works/doi:${encodeURIComponent(clean)}`;
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    });
    if (!res.ok) return null;

    const work = (await res.json()) as {
      cited_by_count?: number;
      primary_location?: { source?: { display_name?: string } };
      host_venue?: { display_name?: string };
    };

    return {
      citationCount:
        typeof work.cited_by_count === "number" ? work.cited_by_count : null,
      publishedVenue:
        work.primary_location?.source?.display_name ??
        work.host_venue?.display_name ??
        null,
    };
  } catch {
    return null;
  }
}
