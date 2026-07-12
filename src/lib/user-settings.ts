import "server-only";
import { db } from "@/db";
import { userSettings } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getUserId } from "@/lib/auth";
import {
  DEFAULT_CITATION_FORMAT,
  isCitationFormat,
  type CitationFormat,
} from "@/lib/citation";

export interface UserSettings {
  citationFormat: CitationFormat;
  subscriptionTier: string;
}

const DEFAULTS: UserSettings = {
  citationFormat: DEFAULT_CITATION_FORMAT,
  subscriptionTier: "free",
};

export async function getUserSettings(userId: string): Promise<UserSettings> {
  const [row] = await db
    .select()
    .from(userSettings)
    .where(eq(userSettings.clerkUserId, userId))
    .limit(1);
  if (!row) return DEFAULTS;
  return {
    citationFormat: isCitationFormat(row.citationFormat)
      ? row.citationFormat
      : DEFAULT_CITATION_FORMAT,
    subscriptionTier: row.subscriptionTier ?? "free",
  };
}

/**
 * Preferred citation format for the current request's user. Signed-out (or
 * Clerk-disabled) users get the APA default.
 */
export async function getCitationFormat(): Promise<CitationFormat> {
  const userId = await getUserId();
  if (!userId) return DEFAULT_CITATION_FORMAT;
  return (await getUserSettings(userId)).citationFormat;
}
