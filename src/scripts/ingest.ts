import "./load-env";
import { runIngest } from "@/lib/ingest";

/**
 * Catalog-first incremental ingest (metadata only — no PDF, no LLM).
 *   npm run ingest
 *   npm run ingest -- --days 14 --limit 100
 *   npm run ingest -- --enrich-summary   # opt-in eager AI (uses budget)
 */
function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const days = Number(argValue("--days")) || 14;
  const limit = Number(argValue("--limit")) || 50;
  const enrichSummary = process.argv.includes("--enrich-summary");
  const skipPdf = !process.argv.includes("--with-pdf");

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
