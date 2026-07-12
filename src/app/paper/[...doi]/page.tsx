import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { after } from "next/server";
import { getPaperByDoi, isBookmarked } from "@/lib/queries";
import { getUserId, clerkEnabled } from "@/lib/auth";
import { formatDate } from "@/lib/utils";
import { BookmarkButton } from "@/components/BookmarkButton";
import { CiteButton } from "@/components/CiteButton";
import { getCitationFormat } from "@/lib/user-settings";
import { Chat } from "@/components/Chat";
import { SummaryPanel } from "@/components/SummaryPanel";
import { EngagementBar } from "@/components/EngagementBar";
import { enqueueJob, processJob } from "@/lib/enrich";
import { hasVoted } from "@/lib/actions";
import { hasUsedChatQuota, getChatQuestionsPerUser, getQuestionsUsed } from "@/lib/chat-quota";

export const dynamic = "force-dynamic";

function decodeDoi(parts: string[]): string {
  return parts.map(decodeURIComponent).join("/");
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ doi: string[] }>;
}): Promise<Metadata> {
  const { doi } = await params;
  const paper = await getPaperByDoi(decodeDoi(doi));
  if (!paper) return { title: "Paper not found — BioXiv" };
  return {
    title: `${paper.title} — BioXiv`,
    description: paper.summary?.tldr ?? paper.abstract.slice(0, 160),
  };
}

export default async function PaperPage({
  params,
}: {
  params: Promise<{ doi: string[] }>;
}) {
  const { doi } = await params;
  const paper = await getPaperByDoi(decodeDoi(doi));
  if (!paper) notFound();

  const userId = await getUserId();
  const bookmarked = userId ? await isBookmarked(userId, paper.id) : false;
  const voted = userId ? await hasVoted(paper.id) : false;
  const chatLimit = await getChatQuestionsPerUser();
  const questionsUsed = userId ? await getQuestionsUsed(userId) : 0;
  const quotaExhausted = userId ? await hasUsedChatQuota(userId) : false;
  const citationFormat = await getCitationFormat();

  // Kick summary job in the background if missing (client also POSTs + polls).
  if (!paper.summary) {
    after(async () => {
      try {
        const { jobId } = await enqueueJob(paper.id, "summary");
        if (jobId) await processJob(jobId);
      } catch {
        // best-effort
      }
    });
  }

  return (
    <div className="space-y-8">
      <Link
        href="/"
        className="inline-flex items-center gap-1 text-[14px] text-muted transition-colors hover:text-foreground"
      >
        ← Back to feed
      </Link>

      <header className="space-y-4">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-muted">
          <span className="rounded-full bg-accent/10 px-2.5 py-0.5 font-medium text-accent">
            {paper.category}
          </span>
          <span>{paper.server}</span>
          {paper.postedDate && (
            <>
              <span aria-hidden>·</span>
              <span>Posted {formatDate(paper.postedDate)}</span>
            </>
          )}
          {typeof paper.citationCount === "number" && (
            <>
              <span aria-hidden>·</span>
              <span>{paper.citationCount} citations</span>
            </>
          )}
        </div>

        <h1 className="text-[30px] font-semibold leading-[1.1] tracking-apple sm:text-[38px]">
          {paper.title}
        </h1>

        {paper.authors.length > 0 && (
          <p className="text-[15px] text-muted">
            {paper.authors.slice(0, 12).join(", ")}
            {paper.authors.length > 12 ? ", et al." : ""}
          </p>
        )}

        <EngagementBar
          paperId={paper.id}
          initialVoteScore={paper.voteScore}
          initialViewCount={paper.viewCount}
          initialVoted={voted}
          authEnabled={clerkEnabled}
        />

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <BookmarkButton
            paperId={paper.id}
            initialBookmarked={bookmarked}
            authEnabled={clerkEnabled}
            variant="full"
          />
          <CiteButton
            defaultFormat={citationFormat}
            paper={{
              title: paper.title,
              authors: paper.authors,
              year: paper.postedDate
                ? paper.postedDate.getFullYear()
                : null,
              server: paper.server,
              doi: paper.doi,
              publishedVenue: paper.publishedVenue,
            }}
          />
          {paper.pdfUrl && (
            <a
              href={paper.pdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-hairline px-4 py-1.5 text-[14px] text-muted transition active:scale-95 hover:text-foreground"
            >
              Read PDF on {paper.server} ↗
            </a>
          )}
          <a
            href={`https://doi.org/${paper.doi}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[13px] text-muted transition-colors hover:text-foreground"
          >
            DOI: {paper.doi}
          </a>
        </div>

        {paper.tags.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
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
      </header>

      <div className="grid gap-8 lg:grid-cols-[1fr_minmax(0,400px)] lg:items-start">
        <div className="space-y-8">
          <SummaryPanel
            paperId={paper.id}
            initial={
              paper.summary
                ? {
                    tldr: paper.summary.tldr,
                    summary: paper.summary.summary,
                    keyFindings: paper.summary.keyFindings,
                    model: paper.summary.model,
                  }
                : null
            }
          />

          <section>
            <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-wide text-muted">
              Original abstract
            </h2>
            <p className="text-[15px] leading-relaxed text-muted">
              {paper.abstract}
            </p>
            <p className="mt-2 text-[12px] text-muted">
              Source: {paper.server} (not AI-generated)
            </p>
          </section>
        </div>

        <div className="lg:sticky lg:top-[76px]">
          <Chat
            doi={paper.doi}
            title={paper.title}
            paperId={paper.id}
            fullTextStatus={paper.fullTextStatus}
            hasFullText={paper.hasFullText}
            authEnabled={clerkEnabled}
            signedIn={!!userId}
            quotaExhausted={quotaExhausted}
            chatLimit={chatLimit}
            questionsUsed={questionsUsed}
          />
        </div>
      </div>
    </div>
  );
}
