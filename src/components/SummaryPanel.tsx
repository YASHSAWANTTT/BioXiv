"use client";

import { useEffect, useState } from "react";

type Status =
  | "ready"
  | "pending"
  | "queued"
  | "failed"
  | "budget_exhausted"
  | "none"
  | "loading";

interface SummaryPayload {
  tldr: string;
  summary: string;
  keyFindings: string[];
  model: string | null;
}

/**
 * Lazy summary sidecar: never shows partial AI text. Polls until ready/failed.
 */
export function SummaryPanel({
  paperId,
  initial,
}: {
  paperId: number;
  initial: SummaryPayload | null;
}) {
  const [status, setStatus] = useState<Status>(initial ? "ready" : "loading");
  const [payload, setPayload] = useState<SummaryPayload | null>(initial);
  const [reason, setReason] = useState<string | undefined>();

  useEffect(() => {
    if (initial) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function kickAndPoll() {
      setStatus("pending");
      try {
        // Fire generation (awaits server-side process).
        const res = await fetch("/api/enrich/summary", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paperId }),
        });
        const data = await res.json();
        if (cancelled) return;

        if (data.status === "ready" && data.tldr) {
          setPayload({
            tldr: data.tldr,
            summary: data.summary,
            keyFindings: data.keyFindings ?? [],
            model: data.model ?? null,
          });
          setStatus("ready");
          return;
        }

        if (data.status === "budget_exhausted") {
          setStatus("budget_exhausted");
          setReason(data.reason);
          return;
        }

        if (data.status === "failed") {
          setStatus("failed");
          setReason(data.reason);
          return;
        }

        // Still pending — poll status endpoint.
        const poll = async () => {
          if (cancelled) return;
          const s = await fetch(`/api/enrich/status?paperId=${paperId}`);
          const st = await s.json();
          if (cancelled) return;

          if (st.summary === "ready" && st.summaryPayload) {
            setPayload(st.summaryPayload);
            setStatus("ready");
            return;
          }
          if (st.summary === "budget_exhausted") {
            setStatus("budget_exhausted");
            setReason(st.reason);
            return;
          }
          if (st.summary === "failed") {
            setStatus("failed");
            setReason(st.reason);
            return;
          }
          setStatus(st.summary === "queued" ? "queued" : "pending");
          timer = setTimeout(poll, 2000);
        };
        timer = setTimeout(poll, 2000);
      } catch {
        if (!cancelled) setStatus("failed");
      }
    }

    kickAndPoll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [paperId, initial]);

  if (status === "ready" && payload) {
    const paragraphs = payload.summary
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);

    return (
      <div className="space-y-8">
        <section className="rounded-[18px] border border-hairline bg-surface p-6">
          <h2 className="text-[12px] font-semibold uppercase tracking-wide text-accent">
            TL;DR
          </h2>
          <p className="mt-2 text-[18px] leading-relaxed">{payload.tldr}</p>
          <p className="mt-3 text-[12px] text-muted">
            Plain-language summary from title &amp; abstract
            {payload.model ? ` · ${payload.model}` : ""}
          </p>
        </section>

        <section>
          <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted">
            Plain-language summary
          </h2>
          <div className="prose-summary text-[16px] text-foreground/90">
            {paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </section>

        {payload.keyFindings.length > 0 && (
          <section>
            <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted">
              Key findings
            </h2>
            <ul className="space-y-2.5">
              {payload.keyFindings.map((f, i) => (
                <li key={i} className="flex gap-3 text-[16px]">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span className="text-foreground/90">{f}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  if (status === "budget_exhausted") {
    return (
      <div className="rounded-[18px] border border-hairline bg-surface p-6 text-[14px] text-muted">
        AI enrichment is paused (budget limit reached). The original abstract
        below is still the source of truth.
        {reason ? ` (${reason})` : ""}
      </div>
    );
  }

  if (status === "failed") {
    return (
      <div className="rounded-[18px] border border-hairline bg-surface p-6 text-[14px] text-muted">
        Could not generate a plain-language summary. Read the original abstract
        below.
      </div>
    );
  }

  return (
    <div className="rounded-[18px] border border-hairline bg-surface p-6">
      <p className="text-[14px] font-medium text-foreground">
        Generating plain-language summary…
      </p>
      <p className="mt-1.5 text-[13px] text-muted">
        Waiting for a complete, cached summary — we won&apos;t show a partial
        draft.
      </p>
    </div>
  );
}
