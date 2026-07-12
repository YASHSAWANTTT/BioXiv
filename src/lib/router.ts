import {
  generateSummary as generateSummaryAnthropic,
  isAnthropicConfigured,
  CHAT_MODEL,
  COMPLEX_CHAT_MODEL,
  type GeneratedSummary,
} from "@/lib/anthropic";
import {
  generateSummaryDeepseek,
  isDeepseekConfigured,
} from "@/lib/deepseek";
import { canSpend, COST_ESTIMATES } from "@/lib/budget";

export type SummarizeResult = GeneratedSummary & {
  model: string;
  provider: "deepseek" | "anthropic";
};

/**
 * Summaries: DeepSeek Flash first (consistent, cheap). Haiku only if DeepSeek
 * is unconfigured or throws a non-budget error.
 */
export async function summarizePaper(
  title: string,
  abstract: string,
  paperId?: number
): Promise<SummarizeResult> {
  if (isDeepseekConfigured()) {
    try {
      const result = await generateSummaryDeepseek(title, abstract, paperId);
      return { ...result, provider: "deepseek" };
    } catch (err) {
      const msg = (err as Error).message;
      if (
        msg === "budget_exhausted" ||
        msg === "daily_cap" ||
        msg === "chat_reserve"
      ) {
        throw err;
      }
      // Fall through to Anthropic when DeepSeek is down.
      if (!isAnthropicConfigured()) throw err;
    }
  }

  if (!isAnthropicConfigured()) {
    throw new Error("No summary provider configured (DeepSeek or Anthropic)");
  }

  const result = await generateSummaryAnthropic(title, abstract, paperId);
  return { ...result, provider: "anthropic" };
}

const COMPLEX_HINT =
  /\b(figure|figures|table|tables|method|methods|supplement|supplementary|appendix|limitations?|statistically|p-value|protocol)\b/i;

export type ChatComplexity = "simple" | "complex";

export function classifyChatComplexity(
  message: string,
  opts?: { mode?: string }
): ChatComplexity {
  if (opts?.mode === "deep") return "complex";
  if (message.length > 400) return "complex";
  if (COMPLEX_HINT.test(message)) return "complex";
  return "simple";
}

export interface ChatModelChoice {
  model: string;
  kind: "chat" | "chat_complex";
  provider: "anthropic";
}

/**
 * Pick Haiku vs Sonnet for chat. Falls back to Haiku if Sonnet budget/cap blocks.
 */
export async function chatModelFor(
  message: string,
  opts?: { mode?: string }
): Promise<ChatModelChoice> {
  const complexity = classifyChatComplexity(message, opts);
  if (complexity === "complex") {
    const gate = await canSpend("chat_complex", COST_ESTIMATES.sonnetChat);
    if (gate.ok) {
      return {
        model: COMPLEX_CHAT_MODEL,
        kind: "chat_complex",
        provider: "anthropic",
      };
    }
  }
  return { model: CHAT_MODEL, kind: "chat", provider: "anthropic" };
}
