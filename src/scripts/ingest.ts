import "./load-env";
import { runAuthorIngest, runIngest } from "@/lib/ingest";

/**
 * Catalog-first incremental ingest (metadata only — no PDF, no LLM).
 *   npm run ingest
 *   npm run ingest -- --days 14 --limit 100
 *   npm run ingest -- --enrich-summary   # opt-in eager AI (uses budget)
 *
 * Author-targeted ingest (Europe PMC → bioRxiv/medRxiv):
 *   npm run ingest -- --authors "Jeffrey D. Jensen" "Vivak Soni" "Susanne P. Pfeifer" "Devangana Shah"
 */
function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function argList(flag: string): string[] {
  const i = process.argv.indexOf(flag);
  if (i < 0) return [];
  const names: string[] = [];
  for (let j = i + 1; j < process.argv.length; j++) {
    const v = process.argv[j]!;
    if (v.startsWith("--")) break;
    names.push(v);
  }
  // Allow a single comma-separated string:
  //   --authors "A, B, C"
  if (names.length === 1 && names[0]!.includes(",")) {
    return names[0]!
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return names;
}

async function main() {
  const authors = argList("--authors");
  const enrichSummary = process.argv.includes("--enrich-summary");
  const skipPdf = !process.argv.includes("--with-pdf");

  if (authors.length > 0) {
    const result = await runAuthorIngest({
      authors,
      skipPdf,
      enrichSummary,
      log: (m) => console.log("[ingest]", m),
    });
    console.table(result);
    process.exit(0);
  }

  const days = Number(argValue("--days")) || 14;
  const limit = Number(argValue("--limit")) || 50;

  const result = await runIngest({
    days,
    limitPerServer: limit,
    skipPdf,
    enrichSummary,
    log: (m) => console.log("[ingest]", m),
  });
  console.table(result);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
