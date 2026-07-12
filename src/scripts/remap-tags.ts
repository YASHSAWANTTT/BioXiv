import "./load-env";
import { db } from "@/db";
import { tags, paperTags } from "@/db/schema";
import { eq, inArray, sql } from "drizzle-orm";
import {
  CONTROLLED_TOPIC_SLUGS,
  normalizeTopics,
} from "@/lib/taxonomy";

/**
 * Remap legacy free-form AI tags onto the controlled topic vocabulary.
 * Papers whose tags don't match anything lose those links (they stay browsable
 * via subject). Orphan uncontrolled tag rows are deleted afterward.
 *
 *   npm run remap-tags
 */
async function main() {
  const links = await db
    .select({
      paperId: paperTags.paperId,
      name: tags.name,
      slug: tags.slug,
    })
    .from(paperTags)
    .innerJoin(tags, eq(paperTags.tagId, tags.id));

  const byPaper = new Map<number, string[]>();
  for (const row of links) {
    const arr = byPaper.get(row.paperId) ?? [];
    arr.push(row.name);
    byPaper.set(row.paperId, arr);
  }

  let remapped = 0;
  let emptied = 0;

  for (const [paperId, names] of byPaper) {
    const next = normalizeTopics(names, 4);
    await db.delete(paperTags).where(eq(paperTags.paperId, paperId));

    if (next.length === 0) {
      emptied += 1;
      continue;
    }

    await db
      .insert(tags)
      .values(next.map((t) => ({ name: t.name, slug: t.slug })))
      .onConflictDoNothing({ target: tags.slug });

    const tagRows = await db
      .select({ id: tags.id })
      .from(tags)
      .where(
        inArray(
          tags.slug,
          next.map((t) => t.slug)
        )
      );

    if (tagRows.length > 0) {
      await db
        .insert(paperTags)
        .values(tagRows.map((t) => ({ paperId, tagId: t.id })))
        .onConflictDoNothing();
    }
    remapped += 1;
  }

  // Drop uncontrolled tag rows that nothing links to anymore.
  const allTags = await db.select({ id: tags.id, slug: tags.slug }).from(tags);
  const junkIds = allTags
    .filter((t) => !CONTROLLED_TOPIC_SLUGS.has(t.slug as never))
    .map((t) => t.id);

  let deleted = 0;
  if (junkIds.length > 0) {
    await db.delete(paperTags).where(inArray(paperTags.tagId, junkIds));
    await db.delete(tags).where(inArray(tags.id, junkIds));
    deleted = junkIds.length;
  }

  const [{ value: remaining }] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(tags);

  console.log({
    papersSeen: byPaper.size,
    remapped,
    emptied,
    junkTagsDeleted: deleted,
    controlledTagsRemaining: remaining,
  });
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
