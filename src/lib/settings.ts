import "server-only";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { eq } from "drizzle-orm";

export const SETTING_KEYS = [
  "ai_budget_cents",
  "ai_chat_reserve_cents",
  "ai_daily_summary_cap",
  "ai_daily_sonnet_cap",
  "chat_questions_per_user",
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];

export type SettingSource = "db" | "env" | "default";

export interface ResolvedSetting {
  key: SettingKey;
  value: number;
  source: SettingSource;
}

const ENV_MAP: Record<SettingKey, string | undefined> = {
  ai_budget_cents: process.env.AI_BUDGET_CENTS,
  ai_chat_reserve_cents: process.env.AI_CHAT_RESERVE_CENTS,
  ai_daily_summary_cap: process.env.AI_DAILY_SUMMARY_CAP,
  ai_daily_sonnet_cap: process.env.AI_DAILY_SONNET_CAP,
  chat_questions_per_user: process.env.CHAT_QUESTIONS_PER_USER,
};

const DEFAULTS: Record<SettingKey, number> = {
  ai_budget_cents: 1000,
  ai_chat_reserve_cents: 300,
  ai_daily_summary_cap: 200,
  ai_daily_sonnet_cap: 10,
  chat_questions_per_user: 1,
};

function parsePositiveInt(raw: string | null | undefined): number | null {
  if (raw == null || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) return null;
  return n;
}

/** Resolve one setting: DB → env → hardcoded default. */
export async function getSetting(key: SettingKey): Promise<ResolvedSetting> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, key))
    .limit(1);

  const fromDb = parsePositiveInt(row?.value);
  if (fromDb !== null) {
    return { key, value: fromDb, source: "db" };
  }

  const fromEnv = parsePositiveInt(ENV_MAP[key]);
  if (fromEnv !== null) {
    return { key, value: fromEnv, source: "env" };
  }

  return { key, value: DEFAULTS[key], source: "default" };
}

export async function getAllSettings(): Promise<ResolvedSetting[]> {
  return Promise.all(SETTING_KEYS.map((k) => getSetting(k)));
}

export async function getSettingValue(key: SettingKey): Promise<number> {
  const s = await getSetting(key);
  return s.value;
}

/** Upsert settings. Only known keys; values must be non-negative integers. */
export async function upsertSettings(
  updates: Partial<Record<SettingKey, number>>
): Promise<void> {
  const now = new Date();
  for (const key of SETTING_KEYS) {
    const value = updates[key];
    if (value === undefined) continue;
    if (!Number.isInteger(value) || value < 0) {
      throw new Error(`Invalid value for ${key}`);
    }
    await db
      .insert(appSettings)
      .values({ key, value: String(value), updatedAt: now })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value: String(value), updatedAt: now },
      });
  }
}
