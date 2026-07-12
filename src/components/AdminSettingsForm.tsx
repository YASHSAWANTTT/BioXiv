"use client";

import { useState, useTransition } from "react";
import { saveAdminSettings } from "@/lib/admin-actions";
import type { ResolvedSetting } from "@/lib/settings";

const LABELS: Record<string, { label: string; help: string }> = {
  ai_budget_cents: {
    label: "AI budget (cents)",
    help: "Hard total across DeepSeek + Anthropic. 1000 = $10.",
  },
  ai_chat_reserve_cents: {
    label: "Chat reserve (cents)",
    help: "Summaries stop before dipping into this floor.",
  },
  ai_daily_summary_cap: {
    label: "Daily summary cap",
    help: "Max summary API calls per UTC day.",
  },
  ai_daily_sonnet_cap: {
    label: "Daily Sonnet cap",
    help: "Max complex (Sonnet) chat calls per UTC day.",
  },
  chat_questions_per_user: {
    label: "Chat questions per user",
    help: "Lifetime limit per signed-in account.",
  },
};

export function AdminSettingsForm({
  settings,
}: {
  settings: ResolvedSetting[];
}) {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setMessage(null);
    setError(null);
    startTransition(async () => {
      const res = await saveAdminSettings(fd);
      if (res.ok) setMessage("Saved. New limits apply on the next request.");
      else setError(res.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-6">
      {settings.map((s) => {
        const meta = LABELS[s.key] ?? { label: s.key, help: "" };
        return (
          <label key={s.key} className="block space-y-1.5">
            <span className="text-[14px] font-medium">{meta.label}</span>
            <input
              name={s.key}
              type="number"
              min={0}
              step={1}
              defaultValue={s.value}
              className="w-full rounded-xl border border-hairline bg-background px-3.5 py-2 text-[15px] outline-none focus:border-accent focus:ring-2 focus:ring-accent/25"
            />
            <span className="block text-[12px] text-muted">
              {meta.help} Currently from{" "}
              <span className="text-foreground/80">{s.source}</span>.
            </span>
          </label>
        );
      })}

      <button
        type="submit"
        disabled={pending}
        className="rounded-full bg-accent px-5 py-2 text-[14px] text-accent-contrast transition active:scale-95 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save settings"}
      </button>

      {message && (
        <p className="text-[14px] text-foreground">{message}</p>
      )}
      {error && (
        <p className="text-[14px] text-red-600 dark:text-red-400">{error}</p>
      )}
    </form>
  );
}
