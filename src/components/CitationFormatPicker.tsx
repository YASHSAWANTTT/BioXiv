"use client";

import { useState, useTransition } from "react";
import {
  CITATION_FORMATS,
  formatCitation,
  type CitationFormat,
  type CitationPaper,
} from "@/lib/citation";
import { saveCitationFormat } from "@/lib/actions";

// A representative paper so the user sees exactly how their choice looks.
const SAMPLE: CitationPaper = {
  title:
    "CRISPR-Cas9 base editing corrects a pathogenic variant in human cells",
  authors: ["Jane A. Doe", "Robert Smith", "Kiran M. Patel"],
  year: 2026,
  server: "biorxiv",
  doi: "10.64898/2026.01.15.000000",
};

export function CitationFormatPicker({
  initial,
}: {
  initial: CitationFormat;
}) {
  const [format, setFormat] = useState<CitationFormat>(initial);
  const [pending, startTransition] = useTransition();
  const [saved, setSaved] = useState(false);

  function choose(f: CitationFormat) {
    if (f === format) return;
    setFormat(f);
    startTransition(async () => {
      const res = await saveCitationFormat(f);
      if (res.ok) {
        setSaved(true);
        setTimeout(() => setSaved(false), 1600);
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {CITATION_FORMATS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => choose(f.id)}
            className={`rounded-full border px-4 py-1.5 text-[14px] transition active:scale-95 ${
              f.id === format
                ? "border-accent bg-accent text-accent-contrast"
                : "border-hairline bg-surface text-muted hover:text-foreground"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="rounded-[14px] border border-hairline bg-surface-2 p-4">
        <div className="mb-1.5 flex items-center gap-2 text-[12px] font-medium uppercase tracking-wide text-muted">
          Preview
          <span
            className={`text-[12px] font-normal normal-case text-accent transition-opacity ${
              saved ? "opacity-100" : "opacity-0"
            }`}
          >
            Saved ✓
          </span>
        </div>
        <p className="whitespace-pre-wrap break-words font-mono text-[13px] leading-relaxed text-foreground/90">
          {formatCitation(format, SAMPLE)}
        </p>
      </div>

      <p className="text-[13px] text-muted">
        Every paper page shows a <span className="font-medium text-foreground">Cite</span> button
        in this format{pending ? " — saving…" : ""}. You can still switch format
        per-paper from that button.
      </p>
    </div>
  );
}
