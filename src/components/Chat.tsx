"use client";

import { useRef, useState, useEffect } from "react";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

type ReadyState = "ready" | "abstract_only" | "preparing";

const QUOTA_COPY_ONE =
  "Preview limit: 1 question per account. Make it count.";

export function Chat({
  doi,
  title,
  paperId,
  fullTextStatus,
  hasFullText = false,
  authEnabled = false,
  signedIn = false,
  quotaExhausted: initialQuotaExhausted = false,
  chatLimit = 1,
  questionsUsed: initialUsed = 0,
}: {
  doi: string;
  title: string;
  paperId: number;
  fullTextStatus: string;
  hasFullText?: boolean;
  authEnabled?: boolean;
  signedIn?: boolean;
  quotaExhausted?: boolean;
  chatLimit?: number;
  questionsUsed?: number;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [questionsUsed, setQuestionsUsed] = useState(initialUsed);
  const [quotaExhausted, setQuotaExhausted] = useState(
    initialQuotaExhausted || (chatLimit > 0 && initialUsed >= chatLimit)
  );
  const [grounding, setGrounding] = useState<string>(
    hasFullText
      ? fullTextStatus === "extracted_truncated"
        ? "full_text_truncated"
        : "full_text"
      : fullTextStatus === "abstract_fallback"
        ? "abstract"
        : "unknown"
  );
  const [ready, setReady] = useState<ReadyState>(
    hasFullText
      ? "ready"
      : fullTextStatus === "abstract_fallback"
        ? "abstract_only"
        : "preparing"
  );
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hasFullText || fullTextStatus === "abstract_fallback") return;

    let cancelled = false;
    (async () => {
      setReady("preparing");
      try {
        const res = await fetch("/api/enrich/full-text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paperId }),
        });
        const data = await res.json();
        if (cancelled) return;
        if (
          data.grounding === "full_text" ||
          data.grounding === "full_text_truncated"
        ) {
          setGrounding(data.grounding);
          setReady("ready");
        } else {
          setGrounding("abstract");
          setReady("abstract_only");
        }
      } catch {
        if (!cancelled) {
          setGrounding("abstract");
          setReady("abstract_only");
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [paperId, hasFullText, fullTextStatus]);

  useEffect(() => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [messages, streaming]);

  const needsSignIn = authEnabled && !signedIn;
  const textReady = ready === "ready" || ready === "abstract_only";
  const canSend = textReady && !needsSignIn && !quotaExhausted && !streaming;

  async function sendText(text: string) {
    if (!text || !canSend) return;

    setError(null);
    const history: Msg[] = [...messages, { role: "user", content: text }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setStreaming(true);

    try {
      const res = await fetch(`/api/chat/${doi}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });

      const g = res.headers.get("X-BioXiv-Grounding");
      if (g) setGrounding(g);

      if (res.status === 401) {
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data.message || "Sign in to ask a question (1 per account)."
        );
      }

      if (res.status === 429) {
        setQuotaExhausted(true);
        const data = await res.json().catch(() => ({}));
        throw new Error(
          data.message ||
            `You've used your ${chatLimit} question limit for this preview.`
        );
      }

      if (res.status === 503) {
        const data = await res.json().catch(() => ({}));
        if (data.status === "extracting") {
          setReady("preparing");
          throw new Error(
            "Still preparing paper text. Wait a moment and try again."
          );
        }
        if (data.status === "budget_exhausted") {
          throw new Error("AI budget limit reached. Chat is paused.");
        }
        throw new Error(
          data.message || "Chat is unavailable — check API keys / budget."
        );
      }

      if (!res.ok || !res.body) {
        throw new Error(`Request failed (${res.status})`);
      }

      const nextUsed = questionsUsed + 1;
      setQuestionsUsed(nextUsed);
      if (nextUsed >= chatLimit) setQuotaExhausted(true);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let acc = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += decoder.decode(value, { stream: true });
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: "assistant", content: acc };
          return next;
        });
      }
    } catch (err) {
      setError((err as Error).message);
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setStreaming(false);
    }
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    sendText(input.trim());
  }

  const suggestions = [
    {
      title: "Explain simply",
      prompt: "Explain this like I'm not a biologist.",
    },
    { title: "The findings", prompt: "What did they actually find?" },
    {
      title: "Limitations",
      prompt: "What are the limitations of this study?",
    },
    { title: "Why it matters", prompt: "Why does this work matter?" },
  ];

  const empty = messages.length === 0;
  const groundingLabel =
    grounding === "full_text"
      ? "Based on extracted full text"
      : grounding === "full_text_truncated"
        ? "Based on partial full text (truncated)"
        : grounding === "abstract"
          ? "Grounded in abstract only (full text unavailable)"
          : "Preparing paper text…";

  const remaining = Math.max(0, chatLimit - questionsUsed);
  const quotaCopy =
    chatLimit === 1
      ? QUOTA_COPY_ONE
      : `Preview limit: ${chatLimit} questions per account (${remaining} left).`;

  let placeholder = "Ask about this paper…";
  if (!textReady) placeholder = "Preparing paper text…";
  else if (needsSignIn)
    placeholder = `Sign in to ask (${chatLimit} question${chatLimit === 1 ? "" : "s"} max)…`;
  else if (quotaExhausted) placeholder = "Question limit reached";

  return (
    <div className="flex h-[560px] flex-col overflow-hidden rounded-[18px] border border-hairline bg-surface">
      <div className="border-b border-hairline px-5 py-3.5">
        <h3 className="text-[15px] font-semibold tracking-apple">Assistant</h3>
        <p className="mt-0.5 text-[12px] text-muted">{groundingLabel}</p>
        <p className="mt-1.5 text-[12px] text-muted">{quotaCopy}</p>
      </div>

      <div ref={scrollRef} className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {!textReady && (
          <p className="text-[14px] text-muted">
            Preparing paper text before answering — we wait for a complete
            extract so answers stay accurate.
          </p>
        )}

        {textReady && needsSignIn && (
          <p className="text-[14px] text-muted">
            Sign in to ask{" "}
            <span className="text-foreground">
              {chatLimit} question{chatLimit === 1 ? "" : "s"}
            </span>{" "}
            about this paper. That&apos;s the preview limit per account.
          </p>
        )}

        {textReady && !needsSignIn && quotaExhausted && empty && (
          <p className="text-[14px] text-muted">
            You&apos;ve already used your {chatLimit} question
            {chatLimit === 1 ? "" : "s"} for this preview. Read the abstract or
            PDF for more.
          </p>
        )}

        {textReady && !needsSignIn && !quotaExhausted && empty && (
          <div className="space-y-4">
            <p className="text-[14px] text-muted">
              {chatLimit === 1
                ? `You get one question about "${title}". Pick a prompt or write your own:`
                : `You have ${remaining} of ${chatLimit} questions left for "${title}". Pick a prompt or write your own:`}
            </p>
            <div className="grid grid-cols-2 gap-2.5">
              {suggestions.map((s) => (
                <button
                  key={s.title}
                  onClick={() => sendText(s.prompt)}
                  disabled={!canSend}
                  className="rounded-xl border border-hairline bg-surface-2 p-3 text-left transition active:scale-[0.98] hover:border-foreground/25 disabled:opacity-50"
                >
                  <span className="block text-[13px] font-semibold">
                    {s.title}
                  </span>
                  <span className="mt-0.5 block text-[12px] leading-snug text-muted">
                    {s.prompt}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, i) => (
          <div
            key={i}
            className={
              m.role === "user" ? "flex justify-end" : "flex justify-start"
            }
          >
            <div
              className={
                m.role === "user"
                  ? "max-w-[85%] rounded-2xl rounded-br-md bg-accent px-3.5 py-2 text-[14px] text-accent-contrast"
                  : "max-w-[90%] whitespace-pre-wrap rounded-2xl rounded-bl-md bg-surface-2 px-3.5 py-2 text-[14px] leading-relaxed"
              }
            >
              {m.content || (
                <span className="inline-flex gap-1">
                  <Dot /> <Dot /> <Dot />
                </span>
              )}
            </div>
          </div>
        ))}

        {quotaExhausted && messages.length > 0 && !streaming && (
          <p className="text-[12px] text-muted">
            That was your preview question limit. Further chat is paused.
          </p>
        )}

        {error && (
          <div className="rounded-xl bg-red-500/10 px-3 py-2 text-[13px] text-red-600 dark:text-red-400">
            {error}
          </div>
        )}
      </div>

      <form
        onSubmit={send}
        className="flex items-center gap-2 border-t border-hairline p-3"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={placeholder}
          disabled={!canSend}
          className="flex-1 rounded-full border border-hairline bg-background px-4 py-2 text-[14px] text-foreground outline-none transition placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/25 disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!canSend || !input.trim()}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-accent-contrast transition active:scale-90 disabled:opacity-40"
          aria-label="Send"
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M12 19V5" />
            <path d="m5 12 7-7 7 7" />
          </svg>
        </button>
      </form>
    </div>
  );
}

function Dot() {
  return (
    <span className="inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-muted" />
  );
}
