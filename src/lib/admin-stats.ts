import "server-only";
import { db } from "@/db";
import {
  aiUsage,
  papers,
  summaries,
  enrichmentJobs,
  bookmarks,
  paperVotes,
  chatQuota,
} from "@/db/schema";
import { desc, gte, sum, count, eq } from "drizzle-orm";
import {
  getAllSettings,
  getSettingValue,
  type ResolvedSetting,
} from "@/lib/settings";
import { getBudgetCents, totalSpentCents } from "@/lib/budget";

export interface AdminStats {
  spend: {
    totalCents: number;
    budgetCents: number;
    remainingCents: number;
    last24hCents: number;
    last7dCents: number;
    byProvider: { provider: string; cents: number; count: number }[];
    byKind: { kind: string; cents: number; count: number }[];
    recent: {
      id: number;
      kind: string;
      provider: string;
      model: string;
      estimatedCents: number;
      paperId: number | null;
      createdAt: Date;
    }[];
  };
  catalog: {
    papers: number;
    summariesByStatus: { status: string; count: number }[];
    fullTextByStatus: { status: string; count: number }[];
  };
  jobs: {
    byStatus: { status: string; count: number }[];
    recentFailed: {
      id: number;
      paperId: number;
      kind: string;
      error: string | null;
      createdAt: Date;
    }[];
  };
  engagement: {
    totalViews: number;
    totalVotes: number;
    bookmarks: number;
  };
  chat: {
    usersUsed: number;
    questionsUsed: number;
    limitPerUser: number;
  };
  settings: ResolvedSetting[];
  keysConfigured: {
    deepseek: boolean;
    anthropic: boolean;
  };
}

function hoursAgo(h: number): Date {
  return new Date(Date.now() - h * 60 * 60 * 1000);
}

export async function getAdminStats(): Promise<AdminStats> {
  const since24h = hoursAgo(24);
  const since7d = hoursAgo(24 * 7);

  const [
    totalCents,
    budget,
    last24hRow,
    last7dRow,
    byProvider,
    byKind,
    recent,
    paperCount,
    summariesByStatus,
    fullTextByStatus,
    jobsByStatus,
    recentFailed,
    viewsRow,
    votesRow,
    bookmarkCount,
    chatUsers,
    chatQuestions,
    limitPerUser,
    settings,
  ] = await Promise.all([
    totalSpentCents(),
    getBudgetCents(),
    db
      .select({ value: sum(aiUsage.estimatedCents) })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, since24h))
      .then((r) => r[0]),
    db
      .select({ value: sum(aiUsage.estimatedCents) })
      .from(aiUsage)
      .where(gte(aiUsage.createdAt, since7d))
      .then((r) => r[0]),
    db
      .select({
        provider: aiUsage.provider,
        cents: sum(aiUsage.estimatedCents),
        count: count(),
      })
      .from(aiUsage)
      .groupBy(aiUsage.provider),
    db
      .select({
        kind: aiUsage.kind,
        cents: sum(aiUsage.estimatedCents),
        count: count(),
      })
      .from(aiUsage)
      .groupBy(aiUsage.kind),
    db
      .select({
        id: aiUsage.id,
        kind: aiUsage.kind,
        provider: aiUsage.provider,
        model: aiUsage.model,
        estimatedCents: aiUsage.estimatedCents,
        paperId: aiUsage.paperId,
        createdAt: aiUsage.createdAt,
      })
      .from(aiUsage)
      .orderBy(desc(aiUsage.createdAt))
      .limit(50),
    db.select({ value: count() }).from(papers).then((r) => Number(r[0]?.value ?? 0)),
    db
      .select({ status: summaries.status, count: count() })
      .from(summaries)
      .groupBy(summaries.status),
    db
      .select({ status: papers.fullTextStatus, count: count() })
      .from(papers)
      .groupBy(papers.fullTextStatus),
    db
      .select({ status: enrichmentJobs.status, count: count() })
      .from(enrichmentJobs)
      .groupBy(enrichmentJobs.status),
    db
      .select({
        id: enrichmentJobs.id,
        paperId: enrichmentJobs.paperId,
        kind: enrichmentJobs.kind,
        error: enrichmentJobs.error,
        createdAt: enrichmentJobs.createdAt,
      })
      .from(enrichmentJobs)
      .where(eq(enrichmentJobs.status, "failed"))
      .orderBy(desc(enrichmentJobs.createdAt))
      .limit(20),
    db
      .select({ value: sum(papers.viewCount) })
      .from(papers)
      .then((r) => r[0]),
    db
      .select({ value: sum(papers.voteScore) })
      .from(papers)
      .then((r) => r[0]),
    db.select({ value: count() }).from(bookmarks).then((r) => Number(r[0]?.value ?? 0)),
    db.select({ value: count() }).from(chatQuota).then((r) => Number(r[0]?.value ?? 0)),
    db
      .select({ value: sum(chatQuota.questionsUsed) })
      .from(chatQuota)
      .then((r) => Number(r[0]?.value ?? 0)),
    getSettingValue("chat_questions_per_user"),
    getAllSettings(),
  ]);

  return {
    spend: {
      totalCents,
      budgetCents: budget,
      remainingCents: budget - totalCents,
      last24hCents: Number(last24hRow?.value ?? 0),
      last7dCents: Number(last7dRow?.value ?? 0),
      byProvider: byProvider.map((r) => ({
        provider: r.provider,
        cents: Number(r.cents ?? 0),
        count: Number(r.count),
      })),
      byKind: byKind.map((r) => ({
        kind: r.kind,
        cents: Number(r.cents ?? 0),
        count: Number(r.count),
      })),
      recent,
    },
    catalog: {
      papers: paperCount,
      summariesByStatus: summariesByStatus.map((r) => ({
        status: r.status,
        count: Number(r.count),
      })),
      fullTextByStatus: fullTextByStatus.map((r) => ({
        status: r.status,
        count: Number(r.count),
      })),
    },
    jobs: {
      byStatus: jobsByStatus.map((r) => ({
        status: r.status,
        count: Number(r.count),
      })),
      recentFailed,
    },
    engagement: {
      totalViews: Number(viewsRow?.value ?? 0),
      totalVotes: Number(votesRow?.value ?? 0),
      bookmarks: bookmarkCount,
    },
    chat: {
      usersUsed: chatUsers,
      questionsUsed: chatQuestions,
      limitPerUser,
    },
    settings,
    keysConfigured: {
      deepseek: !!process.env.DEEPSEEK_API_KEY,
      anthropic: !!process.env.ANTHROPIC_API_KEY,
    },
  };
}
