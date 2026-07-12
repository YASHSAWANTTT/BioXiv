"use client";

import { useEffect, useRef, useState } from "react";
import {
  CITATION_FORMATS,
  formatCitation,
  type CitationFormat,
  type CitationPaper,
} from "@/lib/citation";

/**
 * "[Format] Cite" button. Copies the citation in the user's preferred format
 * (from their settings) and lets them switch format on the spot. Citations are
 * computed client-side from the pure formatter, so switching + copying is
 * instant and works offline.
 */
export function CiteButton({
  paper,
  defaultFormat,
}: {
  paper: CitationPaper;
  defaultFormat: CitationFormat;
}) {
  const [format, setFormat] = useState<CitationFormat>(defaultFormat);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  async function copy(fmt: CitationFormat) {
    try {
      await navigator.clipboard.writeText(formatCitation(fmt, paper));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked — no-op */
    }
  }

  const label = CITATION_FORMATS.find((f) => f.id === format)?.label ?? "APA";

  return (
    <div ref={ref} className="relative inline-flex">
      <div className="inline-flex overflow-hidden rounded-full border border-hairline">
        <button
          type="button"
          onClick={() => copy(format)}
          className="inline-flex items-center gap-1.5 px-4 py-1.5 text-[14px] text-muted transition active:scale-95 hover:text-foreground"
          title={`Copy ${label} citation`}
        >
          <CopyIcon />
          {copied ? "Copied ✓" : `Cite · ${label}`}
        </button>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Choose citation format"
          aria-expanded={open}
          className="border-l border-hairline px-2 text-muted transition active:scale-95 hover:text-foreground"
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="m6 9 6 6 6-6" />
          </svg>
        </button>
      </div>

      {open && (
        <div className="absolute right-0 top-full z-20 mt-1.5 w-40 overflow-hidden rounded-xl border border-hairline bg-surface py-1 shadow-lg">
          {CITATION_FORMATS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setFormat(f.id);
                setOpen(false);
                copy(f.id);
              }}
              className={`flex w-full items-center justify-between px-3.5 py-2 text-left text-[14px] transition hover:bg-foreground/5 ${
                f.id === format ? "text-accent" : "text-foreground"
              }`}
            >
              {f.label}
              {f.id === format && <span aria-hidden>✓</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CopyIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}
