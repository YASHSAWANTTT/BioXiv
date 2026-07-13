import "./load-env";
import { db } from "@/db";
import { papers } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import {
  authorsNeedUpgrade,
  fetchFullAuthorNames,
} from "@/lib/authors";

/**
 * Replace abbreviated "Last, F." author arrays with full display names from
 * Crossref / OpenAlex (matching the bioRxiv website).
 *
 *   npm run fix-authors
 *   npm run fix-authors -- --limit 100
 *   npm run fix-authors -- --doi 10.1101/2025.01.25.634876
 *   npm run fix-authors -- --concurrency 15
 */
function argValue(flag: string): string | undefined {
  const i = process.argv.indexOf(flag);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function mapPool<T>(
  items: T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<void>
): Promise<void> {
  let next = 0;
  async function worker() {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      await fn(items[i]!, i);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(concurrency, items.length) }, () => worker())
  );
}

async function main() {
  const limit = Number(argValue("--limit")) || 0;
  const concurrency = Math.max(1, Number(argValue("--concurrency")) || 12);
  const onlyDoi = argValue("--doi");

  const rows = onlyDoi
    ? await db
        .select({
          id: papers.id,
          doi: papers.biorxivDoi,
          authors: papers.authors,
        })
        .from(papers)
        .where(eq(papers.biorxivDoi, onlyDoi))
    : await db
        .select({
          id: papers.id,
          doi: papers.biorxivDoi,
          authors: papers.authors,
        })
        .from(papers)
        .orderBy(sql`${papers.createdAt} desc`);

  const candidates = rows.filter((r) => authorsNeedUpgrade(r.authors ?? []));
  const batch = limit > 0 ? candidates.slice(0, limit) : candidates;

  console.log(
    `[fix-authors] ${batch.length} of ${candidates.length} abbreviated papers to upgrade` +
      ` (concurrency=${concurrency})` +
      (onlyDoi ? ` (doi=${onlyDoi})` : "")
  );

  let updated = 0;
  let skipped = 0;
  let failed = 0;
  let done = 0;

  await mapPool(batch, concurrency, async (row) => {
    try {
      const full = await fetchFullAuthorNames(row.doi);
      if (!full || full.length === 0) {
        skipped += 1;
        done += 1;
        if (done % 100 === 0 || done === batch.length) {
          console.log(
            `[progress] ${done}/${batch.length} updated=${updated} skipped=${skipped} failed=${failed}`
          );
        }
        return;
      }
      await db
        .update(papers)
        .set({ authors: full })
        .where(eq(papers.id, row.id));
      updated += 1;
    } catch (err) {
      failed += 1;
      console.log(`! ${row.doi}: ${(err as Error).message}`);
    }
    done += 1;
    if (done % 100 === 0 || done === batch.length) {
      console.log(
        `[progress] ${done}/${batch.length} updated=${updated} skipped=${skipped} failed=${failed}`
      );
    }
  });

  console.table({ updated, skipped, failed, considered: batch.length });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
