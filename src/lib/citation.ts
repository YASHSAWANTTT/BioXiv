/**
 * Citation formatting. Pure and dependency-free so it can run on the server or
 * in a client component (the copy button computes formats on the fly).
 *
 * Author data from bioRxiv/medRxiv comes as "Family, I. I." (initials only), so
 * every style below is built from family name + initials — we never invent full
 * given names we don't have.
 */

export type CitationFormat =
  | "apa"
  | "mla"
  | "chicago"
  | "harvard"
  | "vancouver"
  | "bibtex";

export const DEFAULT_CITATION_FORMAT: CitationFormat = "apa";

export const CITATION_FORMATS: { id: CitationFormat; label: string }[] = [
  { id: "apa", label: "APA" },
  { id: "mla", label: "MLA" },
  { id: "chicago", label: "Chicago" },
  { id: "harvard", label: "Harvard" },
  { id: "vancouver", label: "Vancouver" },
  { id: "bibtex", label: "BibTeX" },
];

export function isCitationFormat(v: unknown): v is CitationFormat {
  return (
    typeof v === "string" &&
    CITATION_FORMATS.some((f) => f.id === (v as CitationFormat))
  );
}

export interface CitationPaper {
  title: string;
  authors: string[]; // "Family, I. I."
  year: number | null;
  server: string; // biorxiv | medrxiv
  doi: string;
  publishedVenue?: string | null;
}

interface Name {
  family: string;
  /** Initials as given by the source, e.g. "C." or "F. M." */
  given: string;
}

function parseName(raw: string): Name {
  const [family, given = ""] = raw.split(",").map((s) => s.trim());
  return { family: family || raw.trim(), given };
}

/** Initials with no spaces/periods, e.g. "F. M." -> "FM" (Vancouver style). */
function tightInitials(given: string): string {
  return given.replace(/[^A-Za-z]/g, "").toUpperCase();
}

function venueOf(p: CitationPaper): string {
  if (p.publishedVenue) return p.publishedVenue;
  return p.server.toLowerCase() === "medrxiv" ? "medRxiv" : "bioRxiv";
}

const doiUrl = (doi: string) => `https://doi.org/${doi}`;
const yr = (y: number | null) => (y != null ? String(y) : "n.d.");

/** Join a list with commas and a final connector ("and" / "&"). */
function joinNames(parts: string[], connector: string): string {
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return `${parts[0]} ${connector} ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")}, ${connector} ${parts[parts.length - 1]}`;
}

export function formatCitation(
  format: CitationFormat,
  p: CitationPaper
): string {
  const names = (p.authors ?? []).map(parseName);
  const venue = venueOf(p);
  const url = doiUrl(p.doi);
  const year = yr(p.year);

  switch (format) {
    case "apa": {
      // Family, I. I., & Family2, I.
      const authors = joinNames(
        names.map((n) => (n.given ? `${n.family}, ${n.given}` : n.family)),
        "&"
      );
      return `${authors} (${year}). ${p.title}. ${venue}. ${url}`;
    }

    case "mla": {
      // Up to 2 listed; 3+ -> first author "et al."
      let authors: string;
      if (names.length === 0) authors = "";
      else if (names.length === 1)
        authors = `${names[0].family}, ${names[0].given}`.trim();
      else if (names.length === 2)
        authors = `${names[0].family}, ${names[0].given}, and ${names[1].given} ${names[1].family}`.trim();
      else authors = `${names[0].family}, ${names[0].given}, et al.`.trim();
      return `${authors} "${p.title}." ${venue}, ${year}, ${url}.`;
    }

    case "chicago": {
      // Author-date. First "Family, I.", rest "I. Family".
      const rendered = names.map((n, i) =>
        i === 0
          ? `${n.family}, ${n.given}`.trim()
          : `${n.given} ${n.family}`.trim()
      );
      const authors = joinNames(rendered, "and");
      return `${authors}. ${year}. "${p.title}." ${venue}. ${url}.`;
    }

    case "harvard": {
      const authors = joinNames(
        names.map((n) => (n.given ? `${n.family}, ${n.given}` : n.family)),
        "and"
      );
      return `${authors} (${year}) '${p.title}', ${venue}. doi: ${p.doi}.`;
    }

    case "vancouver": {
      // "Family II", up to 6 authors then et al.
      const rendered = names.map((n) =>
        `${n.family} ${tightInitials(n.given)}`.trim()
      );
      const authors =
        rendered.length > 6
          ? `${rendered.slice(0, 6).join(", ")}, et al.`
          : rendered.join(", ");
      return `${authors}. ${p.title}. ${venue} [preprint]. ${year}. doi:${p.doi}.`;
    }

    case "bibtex": {
      const first = names[0]?.family?.toLowerCase().replace(/[^a-z]/g, "") || "preprint";
      const key = `${first}${p.year ?? ""}`;
      // "Family, I. I. and Family2, I."
      const authorField = names
        .map((n) => (n.given ? `${n.family}, ${n.given}` : n.family))
        .join(" and ");
      const lines = [
        `@article{${key},`,
        `  author  = {${authorField}},`,
        `  title   = {${p.title}},`,
        `  journal = {${venue}},`,
        p.year != null ? `  year    = {${p.year}},` : null,
        `  doi     = {${p.doi}},`,
        `  url     = {${url}}`,
        `}`,
      ].filter(Boolean);
      return lines.join("\n");
    }
  }
}
