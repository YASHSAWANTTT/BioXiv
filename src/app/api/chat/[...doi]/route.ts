import { NextRequest } from "next/server";
import { db } from "@/db";
import { papers } from "@/db/schema";
import { eq } from "drizzle-orm";
import { getAnthropic } from "@/lib/anthropic";
import { chatModelFor } from "@/lib/router";
import { ensureFullText } from "@/lib/enrich";
import { headTailContext } from "@/lib/pdf";
import { getUserId, clerkEnabled } from "@/lib/auth";
import {
  claimChatQuota,
  getChatQuestionsPerUser,
  hasUsedChatQuota,
} from "@/lib/chat-quota";
import {
  COST_ESTIMATES,
  canSpend,
  centsFromTokens,
  recordSpend,
} from "@/lib/budget";

export const runtime = "nodejs";
export const maxDuration = 120;

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

function jsonError(
  status: number,
  body: Record<string, unknown>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ doi: string[] }> }
) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return new Response("ANTHROPIC_API_KEY not configured", { status: 503 });
  }

  if (!clerkEnabled) {
    return jsonError(503, {
      status: "auth_required",
      message: "Sign-in is required for chat.",
    });
  }

  const userId = await getUserId();
  const chatLimit = await getChatQuestionsPerUser();

  if (!userId) {
    return jsonError(401, {
      status: "auth_required",
      message: `Sign in to ask a question. Limit: ${chatLimit} question${chatLimit === 1 ? "" : "s"} per account.`,
    });
  }

  if (await hasUsedChatQuota(userId)) {
    return jsonError(429, {
      status: "quota_exhausted",
      message: `You've used your ${chatLimit} question limit for this preview.`,
      limit: chatLimit,
    });
  }

  const { doi: doiParts } = await params;
  const doi = doiParts.map(decodeURIComponent).join("/");

  const [paper] = await db
    .select()
    .from(papers)
    .where(eq(papers.biorxivDoi, doi))
    .limit(1);
  if (!paper) {
    return new Response("Paper not found", { status: 404 });
  }

  let body: { messages?: ChatMessage[]; mode?: string };
  try {
    body = await req.json();
  } catch {
    return new Response("Invalid JSON body", { status: 400 });
  }

  const history = (body.messages ?? [])
    .filter(
      (m) =>
        (m.role === "user" || m.role === "assistant") &&
        typeof m.content === "string" &&
        m.content.trim()
    )
    .slice(-20);

  if (history.length === 0 || history[history.length - 1].role !== "user") {
    return new Response("Expected a trailing user message", { status: 400 });
  }

  const userMsg = history[history.length - 1].content;

  // Await full-text extract — do not silently answer from abstract while pending.
  const ft = await ensureFullText(paper.id);
  if (ft.grounding === "pending") {
    return jsonError(503, {
      status: "extracting",
      message: "Still preparing paper text. Try again in a moment.",
    });
  }

  const grounding =
    ft.grounding === "full_text"
      ? "full_text"
      : ft.grounding === "full_text_truncated"
        ? "full_text_truncated"
        : "abstract";

  const rawText = ft.text || paper.abstract || "";
  const paperText = headTailContext(rawText, 80_000, 40_000);

  const modelChoice = await chatModelFor(userMsg, { mode: body.mode });
  const estimate =
    modelChoice.kind === "chat_complex"
      ? COST_ESTIMATES.sonnetChat
      : COST_ESTIMATES.haikuChat;
  const gate = await canSpend(modelChoice.kind, estimate);
  if (!gate.ok) {
    return jsonError(503, {
      status: "budget_exhausted",
      reason: gate.reason,
    });
  }

  // Claim after extract/budget checks so we don't burn quota on soft failures.
  const claimed = await claimChatQuota(userId, paper.id);
  if (!claimed) {
    return jsonError(429, {
      status: "quota_exhausted",
      message: `You've used your ${chatLimit} question limit for this preview.`,
      limit: chatLimit,
    });
  }

  const groundingNote =
    grounding === "abstract"
      ? "WARNING: Only the abstract is available (full text extraction failed). Say so if a question needs the full paper."
      : grounding === "full_text_truncated"
        ? "NOTE: Full text was truncated for length; some sections may be missing."
        : "You have the extracted full paper text.";

  const system = `You are a helpful assistant that answers questions about a single scientific preprint, for a reader who is not an expert in the field.

Rules:
- Answer ONLY using the content of the paper provided below. If the paper does not contain the answer, say so plainly instead of guessing.
- Never invent numbers, citations, figures, or findings.
- Explain clearly and avoid unexplained jargon. Define technical terms briefly when you use them.
- Be concise and concrete. Quote or paraphrase the paper where useful.
- This is a preprint and has not been peer reviewed; do not overstate certainty.
- ${groundingNote}

=== PAPER: ${paper.title} ===
${paperText}
=== END OF PAPER ===`;

  const anthropic = getAnthropic();
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const messageStream = anthropic.messages.stream({
          model: modelChoice.model,
          max_tokens: 1500,
          temperature: 0,
          system,
          messages: history.map((m) => ({ role: m.role, content: m.content })),
        });

        messageStream.on("text", (delta) => {
          controller.enqueue(encoder.encode(delta));
        });

        const final = await messageStream.finalMessage();
        const inputTokens = final.usage?.input_tokens ?? 0;
        const outputTokens = final.usage?.output_tokens ?? 0;
        const cents =
          inputTokens || outputTokens
            ? centsFromTokens(
                "anthropic",
                modelChoice.model,
                inputTokens,
                outputTokens
              )
            : estimate;
        await recordSpend({
          kind: modelChoice.kind,
          paperId: paper.id,
          provider: "anthropic",
          model: modelChoice.model,
          estimatedCents: cents,
          inputTokens: inputTokens || undefined,
          outputTokens: outputTokens || undefined,
        });
        controller.close();
      } catch (err) {
        controller.enqueue(
          encoder.encode(
            `\n\n[Error: ${(err as Error).message || "chat failed"}]`
          )
        );
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
      "X-BioXiv-Grounding": grounding,
      "X-BioXiv-Model": modelChoice.model,
      "X-BioXiv-Quota-Remaining": "0",
    },
  });
}
