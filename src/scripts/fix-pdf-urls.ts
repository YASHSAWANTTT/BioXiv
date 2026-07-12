import "./load-env";
import { db } from "@/db";
import { papers } from "@/db/schema";
import { sql } from "drizzle-orm";

/**
 * One-time repair. Earlier ingests trusted the API's "medRxiv"/"bioRxiv" server
 * field, and a case-sensitive host check gave every medRxiv paper a biorxiv.org
 * PDF URL (which 403s). This rewrites those hosts and normalizes the server
 * label to canonical lowercase. Safe to run more than once.
 *   npx tsx src/scripts/fix-pdf-urls.ts
 */
async function main() {
  await db.execute(sql`
    UPDATE papers
    SET pdf_url = replace(pdf_url, 'www.biorxiv.org', 'www.medrxiv.org'),
        server = 'medrxiv'
    WHERE lower(server) = 'medrxiv'
  `);
  await db.execute(
    sql`UPDATE papers SET server = 'biorxiv' WHERE lower(server) = 'biorxiv'`
  );

  const rows = await db
    .select({
      server: papers.server,
      pdfUrl: papers.pdfUrl,
    })
    .from(papers);

  const mismatched = rows.filter(
    (r) =>
      (r.server === "medrxiv" && r.pdfUrl?.includes("www.biorxiv.org")) ||
      (r.server === "biorxiv" && r.pdfUrl?.includes("www.medrxiv.org"))
  );

  const med = rows.filter((r) => r.server === "medrxiv").length;
  const bio = rows.filter((r) => r.server === "biorxiv").length;
  console.log(`Total papers: ${rows.length} (${bio} biorxiv, ${med} medrxiv)`);
  console.log(
    mismatched.length === 0
      ? "All PDF hosts now match their server ✓"
      : `Still mismatched: ${mismatched.length}`
  );
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
