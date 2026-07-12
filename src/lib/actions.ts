"use server";

import { db } from "@/db";
import { bookmarks, papers, paperVotes, userSettings } from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getUserId } from "@/lib/auth";
import { isCitationFormat } from "@/lib/citation";

export interface ToggleResult {
  ok: boolean;
  bookmarked?: boolean;
  needsAuth?: boolean;
}

export async function toggleBookmark(paperId: number): Promise<ToggleResult> {
  const userId = await getUserId();
  if (!userId) return { ok: false, needsAuth: true };

  const existing = await db
    .select({ id: bookmarks.id })
    .from(bookmarks)
    .where(
      and(eq(bookmarks.clerkUserId, userId), eq(bookmarks.paperId, paperId))
    )
    .limit(1);

  let bookmarked: boolean;
  if (existing.length > 0) {
    await db
      .delete(bookmarks)
      .where(
        and(eq(bookmarks.clerkUserId, userId), eq(bookmarks.paperId, paperId))
      );
    bookmarked = false;
  } else {
    await db
      .insert(bookmarks)
      .values({ clerkUserId: userId, paperId })
      .onConflictDoNothing();
    bookmarked = true;
  }

  revalidatePath("/profile");
  return { ok: true, bookmarked };
}

export interface VoteResult {
  ok: boolean;
  voteScore?: number;
  voted?: boolean;
  needsAuth?: boolean;
}

export async function toggleVote(paperId: number): Promise<VoteResult> {
  const userId = await getUserId();
  if (!userId) return { ok: false, needsAuth: true };

  const existing = await db
    .select()
    .from(paperVotes)
    .where(
      and(eq(paperVotes.clerkUserId, userId), eq(paperVotes.paperId, paperId))
    )
    .limit(1);

  let voted: boolean;
  if (existing.length > 0) {
    await db
      .delete(paperVotes)
      .where(
        and(eq(paperVotes.clerkUserId, userId), eq(paperVotes.paperId, paperId))
      );
    await db
      .update(papers)
      .set({ voteScore: sql`greatest(0, ${papers.voteScore} - 1)` })
      .where(eq(papers.id, paperId));
    voted = false;
  } else {
    await db
      .insert(paperVotes)
      .values({ clerkUserId: userId, paperId, value: 1 })
      .onConflictDoNothing();
    await db
      .update(papers)
      .set({ voteScore: sql`${papers.voteScore} + 1` })
      .where(eq(papers.id, paperId));
    voted = true;
  }

  const [row] = await db
    .select({ voteScore: papers.voteScore })
    .from(papers)
    .where(eq(papers.id, paperId))
    .limit(1);

  revalidatePath(`/`);
  return { ok: true, voted, voteScore: row?.voteScore ?? 0 };
}

/** Increment view count once (caller should session-gate). */
export async function recordView(paperId: number): Promise<{ ok: boolean }> {
  await db
    .update(papers)
    .set({ viewCount: sql`${papers.viewCount} + 1` })
    .where(eq(papers.id, paperId));
  return { ok: true };
}

export interface SaveResult {
  ok: boolean;
  needsAuth?: boolean;
}

/** Persist the user's preferred citation format. */
export async function saveCitationFormat(format: string): Promise<SaveResult> {
  const userId = await getUserId();
  if (!userId) return { ok: false, needsAuth: true };
  if (!isCitationFormat(format)) return { ok: false };

  await db
    .insert(userSettings)
    .values({ clerkUserId: userId, citationFormat: format })
    .onConflictDoUpdate({
      target: userSettings.clerkUserId,
      set: { citationFormat: format, updatedAt: new Date() },
    });

  revalidatePath("/settings");
  return { ok: true };
}

export async function hasVoted(
  paperId: number
): Promise<boolean> {
  const userId = await getUserId();
  if (!userId) return false;
  const rows = await db
    .select()
    .from(paperVotes)
    .where(
      and(eq(paperVotes.clerkUserId, userId), eq(paperVotes.paperId, paperId))
    )
    .limit(1);
  return rows.length > 0;
}
