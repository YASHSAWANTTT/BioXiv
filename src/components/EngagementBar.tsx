"use client";

import { useEffect, useState, useTransition } from "react";
import { recordView, toggleVote } from "@/lib/actions";

export function EngagementBar({
  paperId,
  initialVoteScore,
  initialViewCount,
  initialVoted,
  authEnabled,
}: {
  paperId: number;
  initialVoteScore: number;
  initialViewCount: number;
  initialVoted: boolean;
  authEnabled: boolean;
}) {
  const [voteScore, setVoteScore] = useState(initialVoteScore);
  const [viewCount, setViewCount] = useState(initialViewCount);
  const [voted, setVoted] = useState(initialVoted);
  const [pending, startTransition] = useTransition();
  const [authHint, setAuthHint] = useState(false);

  useEffect(() => {
    const key = `bioxiv:viewed:${paperId}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // ignore
    }
    recordView(paperId).then(() => setViewCount((v) => v + 1));
  }, [paperId]);

  function onVote() {
    if (!authEnabled) {
      setAuthHint(true);
      return;
    }
    startTransition(async () => {
      const res = await toggleVote(paperId);
      if (res.needsAuth) {
        setAuthHint(true);
        return;
      }
      if (res.ok) {
        setVoted(!!res.voted);
        if (typeof res.voteScore === "number") setVoteScore(res.voteScore);
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
      <button
        type="button"
        onClick={onVote}
        disabled={pending}
        className={`rounded-full border px-3 py-1.5 transition active:scale-95 ${
          voted
            ? "border-accent bg-accent/10 text-accent"
            : "border-hairline hover:text-foreground"
        }`}
        aria-pressed={voted}
      >
        ▲ Upvote {voteScore > 0 ? voteScore : ""}
      </button>
      <span>
        {viewCount} view{viewCount === 1 ? "" : "s"}
      </span>
      {authHint && (
        <span className="text-muted">Sign in to upvote</span>
      )}
    </div>
  );
}
