import Link from "next/link";
import type { PaperCardData } from "@/lib/queries";
import { HL } from "@/lib/queries";
import { formatDate } from "@/lib/utils";
import { BookmarkButton } from "@/components/BookmarkButton";

export function PaperCard({
  paper,
  bookmarked,
  authEnabled,
}: {
  paper: PaperCardData;
  bookmarked: boolean;
  authEnabled: boolean;
}) {
  return (
    <article className="group rounded-[18px] border border-hairline bg-surface p-6 transition-colors hover:border-foreground/25">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted">
          <span className="rounded-full bg-accent/10 px-2.5 py-0.5 font-medium text-accent">
            {paper.category}
          </span>
          <span>{paper.server}</span>
          {paper.postedDate && (
            <>
              <span aria-hidden>·</span>
              <span>{formatDate(paper.postedDate)}</span>
            </>
          )}
          {typeof paper.citationCount === "number" && (
            <>
              <span aria-hidden>·</span>
              <span>{paper.citationCount} citations</span>
            </>
          )}
          {paper.viewCount > 0 && (
            <>
              <span aria-hidden>·</span>
              <span>{paper.viewCount} views</span>
            </>
          )}
          {paper.voteScore > 0 && (
            <>
              <span aria-hidden>·</span>
              <span>{paper.voteScore} upvotes</span>
            </>
          )}
        </div>
        <BookmarkButton
          paperId={paper.id}
          initialBookmarked={bookmarked}
          authEnabled={authEnabled}
        />
      </div>

      <Link href={`/paper/${paper.doi}`} className="mt-3 block">
        <h2 className="text-[22px] font-semibold leading-snug tracking-apple transition-colors group-hover:text-accent">
          {paper.title}
        </h2>
      </Link>

      {paper.authors.length > 0 && (
        <p className="mt-1.5 text-[13px] text-muted">
          {paper.authors.slice(0, 3).join(", ")}
          {paper.authors.length > 3 ? ", et al." : ""}
        </p>
      )}

      {paper.tldr && (
        <p className="mt-2.5 flex gap-2 leading-relaxed text-foreground/80">
          <Sparkle />
          <span>{paper.tldr}</span>
        </p>
      )}

      {paper.snippet && paper.snippet.includes(HL) && (
        <MatchSnippet snippet={paper.snippet} />
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        {paper.tags.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1">
            {paper.tags.map((t) => (
              <Link
                key={t.slug}
                href={`/?category=${encodeURIComponent(paper.category)}&tag=${t.slug}`}
                className="text-[13px] text-muted transition-colors hover:text-accent"
              >
                {t.name}
              </Link>
            ))}
          </div>
        )}
        <Link
          href={`/paper/${paper.doi}`}
          className="ml-auto text-[14px] font-medium text-accent transition active:scale-95"
        >
          Read &amp; chat →
        </Link>
      </div>
    </article>
  );
}

/**
 * Renders a ts_headline snippet. Matched terms are delimited by the HL sentinel;
 * we split on it and wrap the odd (matched) segments in <mark>. Everything is
 * rendered as React text children, so document content can never inject HTML.
 */
function MatchSnippet({ snippet }: { snippet: string }) {
  const parts = snippet.split(HL);
  return (
    <p className="mt-3 border-l-2 border-accent/30 pl-3 text-[13px] leading-relaxed text-muted">
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <mark
            key={i}
            className="rounded bg-accent/15 px-0.5 font-medium text-foreground"
          >
            {part}
          </mark>
        ) : (
          <span key={i}>{part}</span>
        )
      )}
    </p>
  );
}

function Sparkle() {
  return (
    <svg
      className="mt-1 h-4 w-4 shrink-0 text-accent"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M12 2.5l1.9 5.1a4 4 0 0 0 2.5 2.5l5.1 1.9-5.1 1.9a4 4 0 0 0-2.5 2.5L12 21.5l-1.9-5.1a4 4 0 0 0-2.5-2.5L2.5 12l5.1-1.9a4 4 0 0 0 2.5-2.5L12 2.5z" />
    </svg>
  );
}
