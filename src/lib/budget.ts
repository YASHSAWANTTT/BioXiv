import { db } from "@/db";
import { aiUsage } from "@/db/schema";
import { and, gte, sql, sum } from "drizzle-orm";
import { getSettingValue } from "@/lib/settings";

/** Conservative fallbacks when token usage is missing (cents). */
export const COST_ESTIMATES = {
  deepseekSummary: 1,
  haikuChat: 1,
  sonnetChat: 4,
} as const;

/** DeepSeek V4 Flash cache-miss rates per 1M tokens (docs). */
const DEEPSEEK_FLASH = { inputPerM: 0.14, outputPerM: 0.28 };
const HAIKU = { inputPerM: 1.0, outputPerM: 5.0 };
const SONNET = { inputPerM: 3.0, outputPerM: 15.0 };

function startOfUtcDay(): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

export async function getBudgetCents(): Promise<number> {
  return getSettingValue("ai_budget_cents");
}

export async function getChatReserveCents(): Promise<number> {
  return getSettingValue("ai_chat_reserve_cents");
}

export async function getDailySummaryCap(): Promise<number> {
  return getSettingValue("ai_daily_summary_cap");
}

export async function getDailySonnetCap(): Promise<number> {
  return getSettingValue("ai_daily_sonnet_cap");
}

/** @deprecated Use getBudgetCents — kept for any sync display that needs env-only. */
export function budgetCents(): number {
  return Number(process.env.AI_BUDGET_CENTS) || 1000;
}

export function centsFromTokens(
  provider: "deepseek" | "anthropic",
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const rates =
    provider === "deepseek"
      ? DEEPSEEK_FLASH
      : model.includes("haiku")
        ? HAIKU
        : SONNET;
  const dollars =
    (inputTokens / 1_000_000) * rates.inputPerM +
    (outputTokens / 1_000_000) * rates.outputPerM;
  return Math.max(1, Math.ceil(dollars * 100));
}

export async function totalSpentCents(): Promise<number> {
  const [row] = await db
    .select({ value: sum(aiUsage.estimatedCents) })
    .from(aiUsage);
  return Number(row?.value ?? 0);
}

export async function spentTodayByKind(kind: string): Promise<number> {
  const [row] = await db
    .select({ value: sql<number>`count(*)::int` })
    .from(aiUsage)
    .where(
      and(sql`${aiUsage.kind} = ${kind}`, gte(aiUsage.createdAt, startOfUtcDay()))
    );
  return Number(row?.value ?? 0);
}

export type SpendKind = "summary" | "chat" | "chat_complex";

export interface CanSpendResult {
  ok: boolean;
  reason?: "budget_exhausted" | "daily_cap" | "chat_reserve" | "sonnet_cap";
  remainingCents: number;
}

/**
 * Check whether we can spend `cents` for a given kind.
 * Summaries must leave chat reserve remaining for chat.
 */
export async function canSpend(
  kind: SpendKind,
  cents: number
): Promise<CanSpendResult> {
  const [spent, budget, reserve, summaryCap, sonnetCap] = await Promise.all([
    totalSpentCents(),
    getBudgetCents(),
    getChatReserveCents(),
    getDailySummaryCap(),
    getDailySonnetCap(),
  ]);
  const remaining = budget - spent;

  if (remaining < cents) {
    return { ok: false, reason: "budget_exhausted", remainingCents: remaining };
  }

  if (kind === "summary") {
    if (remaining - cents < reserve) {
      return { ok: false, reason: "chat_reserve", remainingCents: remaining };
    }
    const today = await spentTodayByKind("summary");
    if (today >= summaryCap) {
      return { ok: false, reason: "daily_cap", remainingCents: remaining };
    }
  }

  if (kind === "chat_complex") {
    const today = await spentTodayByKind("chat_complex");
    if (today >= sonnetCap) {
      return { ok: false, reason: "sonnet_cap", remainingCents: remaining };
    }
  }

  return { ok: true, remainingCents: remaining };
}

export async function recordSpend(opts: {
  kind: SpendKind;
  paperId?: number | null;
  provider: "deepseek" | "anthropic";
  model: string;
  estimatedCents: number;
  inputTokens?: number;
  outputTokens?: number;
}): Promise<void> {
  await db.insert(aiUsage).values({
    kind: opts.kind,
    paperId: opts.paperId ?? null,
    provider: opts.provider,
    model: opts.model,
    estimatedCents: opts.estimatedCents,
    inputTokens: opts.inputTokens ?? null,
    outputTokens: opts.outputTokens ?? null,
  });
}
