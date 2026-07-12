export function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

export function formatDate(d: Date | string | null): string {
  if (!d) return "";
  const date = typeof d === "string" ? new Date(d) : d;
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

/** Encode a DOI for use in a URL path segment array-safe way (keeps slashes). */
export function doiToPath(doi: string): string {
  // DOIs contain a single slash (e.g. 10.1101/2024...). The catch-all route
  // reconstructs it, so we can pass it through unencoded.
  return doi;
}
