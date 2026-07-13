/**
 * Resolve display author names in bioRxiv website style: "John W. Terbot II".
 * The bioRxiv details API only returns abbreviated "Last, F." — Crossref,
 * OpenAlex, and Europe PMC have fuller given names.
 */

const UA =
  "BioXiv/0.1 (https://github.com/YASHSAWANTTT/BioXiv; mailto:dev@example.com)";

function cleanDoi(doi: string): string {
  return doi.replace(/^https?:\/\/doi\.org\//i, "").trim();
}

/** True when a name looks like the abbreviated bioRxiv API form "Last, F. M.". */
export function isAbbreviatedAuthor(name: string): boolean {
  return /^[^,]+,\s*[A-Za-z](\.|\s|$)/.test(name.trim());
}

export function authorsNeedUpgrade(authors: string[]): boolean {
  if (authors.length === 0) return true;
  const abbreviated = authors.filter(isAbbreviatedAuthor).length;
  return abbreviated >= Math.ceil(authors.length / 2);
}

async function fetchJson(
  url: string,
  retries = 3
): Promise<unknown | null> {
  for (let attempt = 0; attempt < retries; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": UA },
        cache: "no-store",
      });
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      if (!res.ok) return null;
      return await res.json();
    } catch {
      await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
    }
  }
  return null;
}

async function fromCrossref(doi: string): Promise<string[] | null> {
  const data = (await fetchJson(
    `https://api.crossref.org/works/${encodeURIComponent(doi)}`
  )) as {
    message?: {
      author?: {
        given?: string;
        family?: string;
        suffix?: string;
        name?: string;
      }[];
    };
  } | null;
  if (!data) return null;

  const list = data.message?.author ?? [];
  if (list.length === 0) return null;

  const names = list
    .map((a) => {
      if (a.name?.trim()) return a.name.trim();
      const given = (a.given ?? "").trim();
      const family = (a.family ?? "").trim();
      const suffix = (a.suffix ?? "").trim();
      if (!family && !given) return "";
      if (!given) return [family, suffix].filter(Boolean).join(" ");
      return [given, family, suffix].filter(Boolean).join(" ");
    })
    .filter(Boolean);

  return names.length > 0 ? names : null;
}

async function fromOpenAlex(doi: string): Promise<string[] | null> {
  const work = (await fetchJson(
    `https://api.openalex.org/works/doi:${encodeURIComponent(doi)}`
  )) as {
    authorships?: {
      raw_author_name?: string;
      author?: { display_name?: string };
    }[];
  } | null;
  if (!work) return null;

  const names = (work.authorships ?? [])
    .map((a) => (a.raw_author_name || a.author?.display_name || "").trim())
    .filter(Boolean);
  return names.length > 0 ? names : null;
}

/** Expand Europe PMC firstName + initials + lastName → "John W. Terbot". */
function formatEpmcAuthor(a: {
  firstName?: string;
  lastName?: string;
  initials?: string;
  fullName?: string;
}): string {
  const first = (a.firstName ?? "").trim();
  const last = (a.lastName ?? "").trim();
  const initials = (a.initials ?? "").replace(/[^A-Za-z]/g, "").toUpperCase();

  if (first && last) {
    const firstInitial = first[0]?.toUpperCase() ?? "";
    const middleChars =
      initials.startsWith(firstInitial) && initials.length > 1
        ? initials.slice(1)
        : initials.length > firstInitial.length
          ? initials.slice(firstInitial.length)
          : "";
    const middle = middleChars
      .split("")
      .map((c) => `${c}.`)
      .join(" ");
    return [first, middle, last].filter(Boolean).join(" ").replace(/\s+/g, " ");
  }
  return (a.fullName ?? "").trim();
}

async function fromEuropePmc(doi: string): Promise<string[] | null> {
  const params = new URLSearchParams({
    query: `DOI:${doi}`,
    format: "json",
    resultType: "core",
    pageSize: "1",
  });
  const data = (await fetchJson(
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?${params}`
  )) as {
    resultList?: {
      result?: {
        authorList?: {
          author?: {
            firstName?: string;
            lastName?: string;
            initials?: string;
            fullName?: string;
          }[];
        };
      }[];
    };
  } | null;
  if (!data) return null;

  const authors = data.resultList?.result?.[0]?.authorList?.author ?? [];
  const names = authors.map(formatEpmcAuthor).filter(Boolean);
  // Prefer EPMC only when it actually expanded beyond initials-only.
  if (names.length === 0) return null;
  if (names.every((n) => !n.includes(" ") || /^[A-Z]\.?\s/.test(n))) {
    // Still looks like initials-heavy; keep if any has a real given name (>1 char before space)
    const hasGiven = names.some((n) => /^[A-Za-z]{2,}\s/.test(n));
    if (!hasGiven) return null;
  }
  return names;
}

/**
 * Full display names for a preprint DOI. Prefers Crossref (closest to the
 * bioRxiv website), then OpenAlex, then Europe PMC.
 */
export async function fetchFullAuthorNames(
  doi: string
): Promise<string[] | null> {
  const clean = cleanDoi(doi);
  if (!clean) return null;
  return (
    (await fromCrossref(clean)) ??
    (await fromOpenAlex(clean)) ??
    (await fromEuropePmc(clean))
  );
}
