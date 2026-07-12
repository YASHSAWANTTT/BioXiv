"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/admin";
import {
  SETTING_KEYS,
  upsertSettings,
  type SettingKey,
} from "@/lib/settings";

export type SaveSettingsResult =
  | { ok: true }
  | { ok: false; error: string };

export async function saveAdminSettings(
  formData: FormData
): Promise<SaveSettingsResult> {
  await requireAdmin();

  const updates: Partial<Record<SettingKey, number>> = {};
  for (const key of SETTING_KEYS) {
    const raw = formData.get(key);
    if (raw == null || String(raw).trim() === "") continue;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) {
      return { ok: false, error: `${key} must be a non-negative integer` };
    }
    updates[key] = n;
  }

  if (Object.keys(updates).length === 0) {
    return { ok: false, error: "No settings to update" };
  }

  try {
    await upsertSettings(updates);
    revalidatePath("/admin");
    revalidatePath("/admin/settings");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: (err as Error).message };
  }
}
