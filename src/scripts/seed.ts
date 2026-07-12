import "./load-env";
import { runIngest } from "@/lib/ingest";

/**
 * Seed with recent catalog metadata (no AI / PDF by default).
 *   npm run seed
 *   npm run seed -- --days 7 --limit 40
 *   npm run seed -- --enrich-summary --with-pdf
 */
function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const days = Number(argValue("--days")) || 14;
  const limit = Number(argValue("--limit")) || 40;
  const enrichSummary = process.argv.includes("--enrich-summary");
  const skipPdf = !process.argv.includes("--with-pdf");

  console.log(
    `Catalog seed: last ${days} days, up to ${limit}/server, skipPdf=${skipPdf}, enrichSummary=${enrichSummary}`
  );

  const start = Date.now();
  const result = await runIngest({
    days,
    limitPerServer: limit,
    skipPdf,
    enrichSummary,
    log: (m) => console.log(m),
  });

  console.log("\nDone in", ((Date.now() - start) / 1000).toFixed(1), "s");
  console.table(result);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
