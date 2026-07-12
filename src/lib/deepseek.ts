import {
  CONTROLLED_TOPIC_NAMES,
  normalizeTopics,
} from "@/lib/taxonomy";
import type { GeneratedSummary } from "@/lib/anthropic";
import {
  COST_ESTIMATES,
  canSpend,
  centsFromTokens,
  recordSpend,
} from "@/lib/budget";

export const DEEPSEEK_SUMMARY_MODEL =
  process.env.DEEPSEEK_SUMMARY_MODEL || "deepseek-v4-flash";

const BASE_URL =
  process.env.DEEPSEEK_BASE_URL || "https://api.deepseek.com";

const SYSTEM = `You are a science communicator who explains biology preprints to a curious non-expert audience. Write clearly, avoid jargon (or briefly define it), and never invent findings that are not supported by the provided title and abstract. Respond with a single JSON object only — no markdown fences.`;

function deepseekEnabled(): boolean {
  return !!process.env.DEEPSEEK_API_KEY;
}

export function isDeepseekConfigured(): boolean {
  return deepseekEnabled();
}

interface ChatCompletionResponse {
  choices?: { message?: { content?: string } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

function parseSummaryJson(raw: string): GeneratedSummary {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "");
  const parsed = JSON.parse(cleaned) as {
    tldr?: string;
    summary?: string;
    key_findings?: string[];
    tags?: string[];
  };
  if (!parsed.tldr?.trim() || !parsed.summary?.trim()) {
    throw new Error("DeepSeek summary missing required fields");
  }
  return {
    tldr: parsed.tldr.trim(),
    summary: parsed.summary.trim(),
    keyFindings: (parsed.key_findings ?? []).map((s) => s.trim()).filter(Boolean),
    tags: normalizeTopics(parsed.tags ?? [], 4).map((t) => t.name),
  };
}

/**
 * Generate a structured summary via DeepSeek V4 Flash (non-thinking, JSON).
 * Records spend in ai_usage. Throws if budget exhausted or API fails.
 */
export async function generateSummaryDeepseek(
  title: string,
  abstract: string,
  paperId?: number
): Promise<GeneratedSummary & { model: string }> {
  if (!deepseekEnabled()) {
    throw new Error("DEEPSEEK_API_KEY is not set");
  }

  const gate = await canSpend("summary", COST_ESTIMATES.deepseekSummary);
  if (!gate.ok) {
    throw new Error(gate.reason ?? "budget_exhausted");
  }

  const cappedAbstract = (abstract?.trim() || "(no abstract provided)").slice(
    0,
    12000
  );
  const topicList = CONTROLLED_TOPIC_NAMES.join(", ");
  const userContent = `Title: ${title}

Abstract:
${cappedAbstract}

Return JSON with keys:
- tldr: string (1-2 sentence plain-language takeaway)
- summary: string (2-4 short paragraphs separated by blank lines)
- key_findings: string[] (3-6 concrete findings)
- tags: string[] (2-4 topics chosen ONLY from: ${topicList})`;

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch(`${BASE_URL}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
      },
      body: JSON.stringify({
        model: DEEPSEEK_SUMMARY_MODEL,
        temperature: 0,
        // Non-thinking for cheaper structured JSON (DeepSeek V4).
        thinking: { type: "disabled" },
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          {
            role: "user",
            content:
              attempt === 0
                ? userContent
                : `${userContent}\n\nKeep the summary to at most 3 short paragraphs.`,
          },
        ],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "");
      lastErr = new Error(`DeepSeek API ${res.status}: ${body.slice(0, 200)}`);
      continue;
    }

    const data = (await res.json()) as ChatCompletionResponse;
    const content = data.choices?.[0]?.message?.content;
    if (!content) {
      lastErr = new Error("DeepSeek returned empty content");
      continue;
    }

    try {
      const summary = parseSummaryJson(content);
      const inputTokens = data.usage?.prompt_tokens ?? 0;
      const outputTokens = data.usage?.completion_tokens ?? 0;
      const cents =
        inputTokens || outputTokens
          ? centsFromTokens(
              "deepseek",
              DEEPSEEK_SUMMARY_MODEL,
              inputTokens,
              outputTokens
            )
          : COST_ESTIMATES.deepseekSummary;

      await recordSpend({
        kind: "summary",
        paperId,
        provider: "deepseek",
        model: DEEPSEEK_SUMMARY_MODEL,
        estimatedCents: cents,
        inputTokens: inputTokens || undefined,
        outputTokens: outputTokens || undefined,
      });

      return { ...summary, model: DEEPSEEK_SUMMARY_MODEL };
    } catch (err) {
      lastErr = err as Error;
    }
  }

  throw lastErr ?? new Error("DeepSeek summary generation failed");
}
