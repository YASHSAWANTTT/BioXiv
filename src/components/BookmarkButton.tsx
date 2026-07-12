"use client";

import { useState, useTransition } from "react";
import { toggleBookmark } from "@/lib/actions";

export function BookmarkButton({
  paperId,
  initialBookmarked,
  authEnabled,
  variant = "icon",
}: {
  paperId: number;
  initialBookmarked: boolean;
  authEnabled: boolean;
  variant?: "icon" | "full";
}) {
  const [bookmarked, setBookmarked] = useState(initialBookmarked);
  const [pending, startTransition] = useTransition();
  const [prompt, setPrompt] = useState(false);

  function onClick() {
    startTransition(async () => {
      const res = await toggleBookmark(paperId);
      if (res.needsAuth) {
        setPrompt(true);
        setTimeout(() => setPrompt(false), 2500);
        return;
      }
      if (res.ok) setBookmarked(!!res.bookmarked);
    });
  }

  const label = bookmarked ? "Saved" : "Save";

  return (
    <div className="relative inline-flex">
      <button
        type="button"
        onClick={onClick}
        disabled={pending}
        aria-pressed={bookmarked}
        title={authEnabled ? label : "Sign in to save papers"}
        className={
          variant === "full"
            ? `inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 text-[14px] transition active:scale-95 ${
                bookmarked
                  ? "border-accent bg-accent/10 text-accent"
                  : "border-hairline text-muted hover:text-foreground"
              }`
            : `inline-flex h-8 w-8 items-center justify-center rounded-full transition active:scale-95 hover:bg-foreground/5 ${
                bookmarked ? "text-accent" : "text-muted"
              }`
        }
      >
        <BookmarkIcon filled={bookmarked} />
        {variant === "full" && <span>{label}</span>}
      </button>
      {prompt && (
        <span className="absolute right-0 top-full z-10 mt-1.5 whitespace-nowrap rounded-lg bg-foreground px-2.5 py-1 text-xs text-background">
          Sign in to save papers
        </span>
      )}
    </div>
  );
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}
