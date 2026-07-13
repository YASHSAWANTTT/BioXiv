"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

// Example queries that type themselves out as an animated placeholder.
const EXAMPLES = [
  "Jeffrey Jensen",
  "CRISPR base editing in human cells",
  "single-cell RNA sequencing of tumors",
  "salt stress tolerance in rice",
  "mRNA vaccine design",
  "gut microbiome and immunity",
  "protein structure prediction",
];

const DEBOUNCE_MS = 300;

export function SearchBar() {
  const router = useRouter();
  const params = useSearchParams();
  const [value, setValue] = useState(params.get("q") ?? "");
  const [focused, setFocused] = useState(false);
  const [isPending, startTransition] = useTransition();
  const typed = useTypewriter(EXAMPLES);

  // Build the next URL for a given query, preserving other filters.
  function urlFor(q: string): string {
    const next = new URLSearchParams(params.toString());
    const trimmed = q.trim();
    if (trimmed) next.set("q", trimmed);
    else next.delete("q");
    next.delete("page");
    const qs = next.toString();
    return qs ? `/?${qs}` : "/";
  }

  function navigate(q: string) {
    startTransition(() => router.replace(urlFor(q), { scroll: false }));
  }

  // Live search: debounce keystrokes, then update the feed. Clearing the box
  // (value === "") drops the `q` param and returns to the normal feed.
  useEffect(() => {
    const current = params.get("q") ?? "";
    if (value.trim() === current.trim()) return; // already in sync — no-op
    const handle = setTimeout(() => navigate(value), DEBOUNCE_MS);
    return () => clearTimeout(handle);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, params]);

  function submit(e: React.FormEvent) {
    e.preventDefault(); // Enter searches immediately, skipping the debounce.
    navigate(value);
  }

  const showTypewriter = value === "" && !focused;

  return (
    <form onSubmit={submit} className="relative">
      <input
        type="search"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        aria-label="Search every paper"
        placeholder={focused ? "Search titles, authors, abstracts…" : ""}
        className="w-full rounded-full border border-hairline bg-surface py-3.5 pl-12 pr-4 text-[16px] text-foreground outline-none transition placeholder:text-muted focus:border-accent focus:ring-2 focus:ring-accent/25"
      />

      {/* Animated placeholder — cycles example queries when the box is empty. */}
      {showTypewriter && (
        <div className="pointer-events-none absolute inset-y-0 left-12 right-12 flex items-center overflow-hidden">
          <span className="truncate text-[16px] text-muted">
            {typed}
            <span className="animate-caret ml-0.5 font-normal text-muted">|</span>
          </span>
        </div>
      )}

      {/* Search icon, or a spinner while the feed is updating. */}
      <span className="pointer-events-none absolute left-[18px] top-1/2 -translate-y-1/2 text-muted">
        {isPending ? (
          <svg
            className="animate-spin"
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden
          >
            <circle
              cx="12"
              cy="12"
              r="9"
              stroke="currentColor"
              strokeWidth="2"
              className="opacity-25"
            />
            <path
              d="M21 12a9 9 0 0 0-9-9"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            />
          </svg>
        ) : (
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-hidden
          >
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
        )}
      </span>
    </form>
  );
}

/** Types each phrase out, pauses, deletes it, then moves to the next — forever. */
function useTypewriter(
  phrases: string[],
  { typeMs = 55, deleteMs = 28, pauseMs = 1500 } = {}
): string {
  const [text, setText] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let phrase = 0;
    let char = 0;
    let deleting = false;

    function tick() {
      const full = phrases[phrase];
      if (!deleting) {
        char++;
        setText(full.slice(0, char));
        if (char === full.length) {
          deleting = true;
          timer.current = setTimeout(tick, pauseMs);
          return;
        }
        timer.current = setTimeout(tick, typeMs);
      } else {
        char--;
        setText(full.slice(0, char));
        if (char === 0) {
          deleting = false;
          phrase = (phrase + 1) % phrases.length;
          timer.current = setTimeout(tick, typeMs);
          return;
        }
        timer.current = setTimeout(tick, deleteMs);
      }
    }

    timer.current = setTimeout(tick, typeMs);
    return () => clearTimeout(timer.current);
  }, [phrases, typeMs, deleteMs, pauseMs]);

  return text;
}
