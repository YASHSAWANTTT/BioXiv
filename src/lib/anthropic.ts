import Anthropic from "@anthropic-ai/sdk";
import {
  CONTROLLED_TOPIC_NAMES,
  normalizeTopics,
} from "@/lib/taxonomy";
import {
  COST_ESTIMATES,
  canSpend,
  centsFromTokens,
  recordSpend,
} from "@/lib/budget";

/** @deprecated Prefer CHAT_MODEL / COMPLEX_CHAT_MODEL */
export const MODEL =
  process.env.ANTHROPIC_CHAT_MODEL || "claude-haiku-4-5";

export const CHAT_MODEL =
  process.env.ANTHROPIC_CHAT_MODEL || "claude-haiku-4-5";

export const COMPLEX_CHAT_MODEL =
  process.env.ANTHROPIC_COMPLEX_CHAT_MODEL || "claude-sonnet-4-6";

let client: Anthropic | null = null;

export function getAnthropic(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error(
      "ANTHROPIC_API_KEY is not set. Add it to .env.local to generate summaries and use chat."
    );
  }
  if (!client) client = new Anthropic();
  return client;
}

export function isAnthropicConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

export interface GeneratedSummary {
  tldr: string;
  summary: string;
  keyFindings: string[];
  tags: string[];
}

const SYSTEM = `You are a science communicator who explains biology preprints to a curious non-expert audience. Write clearly, avoid jargon (or briefly define it), and never invent findings that are not supported by the provided title and abstract. Record your answer by calling the save_summary tool exactly once.`;

const SUMMARY_TOOL: Anthropic.Tool = {
  name: "save_summary",
  description:
    "Save the plain-language summary, key findings, and topic tags for the paper.",
  input_schema: {
    type: "object",
    properties: {
      tldr: {
        type: "string",
        description: "1-2 sentence plain-language takeaway.",
      },
      summary: {
        type: "string",
        description:
          "2-4 short paragraphs, plain language, for a non-expert. Separate paragraphs with a blank line.",
      },
      key_findings: {
        type: "array",
        items: { type: "string" },
        description: "3-6 concrete findings, each one sentence.",
      },
      tags: {
        type: "array",
        items: {
          type: "string",
          enum: [...CONTROLLED_TOPIC_NAMES],
        },
        description:
          "2-4 cross-cutting research topics from the allowed list only. Pick the best matches for methods, approaches, or problem areas — do not invent new labels.",
        minItems: 1,
        maxItems: 4,
      },
    },
    required: ["tldr", "summary", "key_findings", "tags"],
  },
};

/**
 * Anthropic fallback summarizer (Haiku). Prefer DeepSeek via router.
 * temperature 0 for consistency.
 */
export async function generateSummary(
  title: string,
  abstract: string,
  paperId?: number
): Promise<GeneratedSummary & { model: string }> {
  const gate = await canSpend("summary", COST_ESTIMATES.haikuChat);
  if (!gate.ok) {
    throw new Error(gate.reason ?? "budget_exhausted");
  }

  const anthropic = getAnthropic();
  const model = CHAT_MODEL;

  const cappedAbstract = (abstract?.trim() || "(no abstract provided)").slice(
    0,
    12000
  );
  const userContent = `Title: ${title}\n\nAbstract:\n${cappedAbstract}`;

  let lastErr: Error | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const system =
      attempt === 0
        ? SYSTEM
        : `${SYSTEM} Keep the summary to at most 3 short paragraphs and be concise so the whole response fits comfortably.`;

    const response = await anthropic.messages.create({
      model,
      max_tokens: 3000,
      temperature: 0,
      system,
      tools: [SUMMARY_TOOL],
      tool_choice: { type: "tool", name: SUMMARY_TOOL.name },
      messages: [{ role: "user", content: userContent }],
    });

    const toolUse = response.content.find((b) => b.type === "tool_use");
    const parsed =
      toolUse?.type === "tool_use"
        ? (toolUse.input as {
            tldr?: string;
            summary?: string;
            key_findings?: string[];
            tags?: string[];
          })
        : null;

    if (!parsed || !parsed.tldr?.trim() || !parsed.summary?.trim()) {
      lastErr = new Error(
        response.stop_reason === "max_tokens"
          ? "Summary truncated (hit max_tokens)"
          : "Summary response missing required fields"
      );
      continue;
    }

    const inputTokens = response.usage?.input_tokens ?? 0;
    const outputTokens = response.usage?.output_tokens ?? 0;
    const cents =
      inputTokens || outputTokens
        ? centsFromTokens("anthropic", model, inputTokens, outputTokens)
        : COST_ESTIMATES.haikuChat;

    await recordSpend({
      kind: "summary",
      paperId,
      provider: "anthropic",
      model,
      estimatedCents: cents,
      inputTokens: inputTokens || undefined,
      outputTokens: outputTokens || undefined,
    });

    return {
      tldr: parsed.tldr,
      summary: parsed.summary,
      keyFindings: (parsed.key_findings ?? [])
        .map((s) => s.trim())
        .filter(Boolean),
      tags: normalizeTopics(parsed.tags ?? [], 4).map((t) => t.name),
      model,
    };
  }

  throw lastErr ?? new Error("Summary generation failed");
}
