import "server-only";
import { db } from "@/db";
import { chatQuota } from "@/db/schema";
import { and, eq, lt, sql } from "drizzle-orm";
import { getSettingValue } from "@/lib/settings";

export async function getChatQuestionsPerUser(): Promise<number> {
  const n = await getSettingValue("chat_questions_per_user");
  return Math.max(0, n);
}

export async function getQuestionsUsed(clerkUserId: string): Promise<number> {
  const [row] = await db
    .select({ questionsUsed: chatQuota.questionsUsed })
    .from(chatQuota)
    .where(eq(chatQuota.clerkUserId, clerkUserId))
    .limit(1);
  return row?.questionsUsed ?? 0;
}

/** True when the user has no remaining chat questions. */
export async function hasUsedChatQuota(clerkUserId: string): Promise<boolean> {
  const [used, limit] = await Promise.all([
    getQuestionsUsed(clerkUserId),
    getChatQuestionsPerUser(),
  ]);
  if (limit <= 0) return true;
  return used >= limit;
}

/**
 * Atomically claim one chat question under the configured limit.
 * Returns false if quota is exhausted.
 */
export async function claimChatQuota(
  clerkUserId: string,
  paperId: number
): Promise<boolean> {
  const limit = await getChatQuestionsPerUser();
  if (limit <= 0) return false;

  // First question: insert row.
  const inserted = await db
    .insert(chatQuota)
    .values({
      clerkUserId,
      paperId,
      questionsUsed: 1,
      updatedAt: new Date(),
    })
    .onConflictDoNothing()
    .returning({ clerkUserId: chatQuota.clerkUserId });

  if (inserted.length > 0) return true;

  // Subsequent: increment only while under limit.
  const updated = await db
    .update(chatQuota)
    .set({
      questionsUsed: sql`${chatQuota.questionsUsed} + 1`,
      paperId,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(chatQuota.clerkUserId, clerkUserId),
        lt(chatQuota.questionsUsed, limit)
      )
    )
    .returning({ clerkUserId: chatQuota.clerkUserId });

  return updated.length > 0;
}
