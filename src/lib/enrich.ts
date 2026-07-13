import { db } from "@/db";
import {
  papers,
  summaries,
  tags,
  paperTags,
  enrichmentJobs,
} from "@/db/schema";
import { and, eq, inArray, lt, or, sql } from "drizzle-orm";
import { extractPdfText } from "@/lib/pdf";
import { summarizePaper } from "@/lib/router";
import { normalizeTopics } from "@/lib/taxonomy";

export type EnrichKind = "summary" | "full_text";

export type EnrichStatus =
  | "ready"
  | "pending"
  | "queued"
  | "running"
  | "failed"
  | "budget_exhausted"
  | "none";

async function linkTags(paperId: number, tagNames: string[]): Promise<void> {
  const normalized = normalizeTopics(tagNames, 4);
  if (normalized.length === 0) return;

  const rows = normalized.map((t) => ({ name: t.name, slug: t.slug }));
  await db.insert(tags).values(rows).onConflictDoNothing({ target: tags.slug });

  const slugs = rows.map((r) => r.slug);
  const tagRows = await db
    .select({ id: tags.id, slug: tags.slug })
    .from(tags)
    .where(inArray(tags.slug, slugs));

  if (tagRows.length === 0) return;

  await db
    .insert(paperTags)
    .values(tagRows.map((t) => ({ paperId, tagId: t.id })))
    .onConflictDoNothing();
}

/**
 * Enqueue a sidecar job if the artifact is not already ready.
 * Returns current high-level status for the client.
 */
export async function enqueueJob(
  paperId: number,
  kind: EnrichKind
): Promise<{ status: EnrichStatus; jobId?: number }> {
  if (kind === "summary") {
    const [existing] = await db
      .select({ status: summaries.status })
      .from(summaries)
      .where(eq(summaries.paperId, paperId))
      .limit(1);
    if (existing?.status === "ready") return { status: "ready" };
  } else {
    const [paper] = await db
      .select({ fullTextStatus: papers.fullTextStatus })
      .from(papers)
      .where(eq(papers.id, paperId))
      .limit(1);
    if (
      paper?.fullTextStatus === "extracted" ||
      paper?.fullTextStatus === "extracted_truncated"
    ) {
      return { status: "ready" };
    }
    if (paper?.fullTextStatus === "abstract_fallback") {
      return { status: "failed" };
    }
  }

  const [job] = await db
    .insert(enrichmentJobs)
    .values({ paperId, kind, status: "queued" })
    .onConflictDoUpdate({
      target: [enrichmentJobs.paperId, enrichmentJobs.kind],
      set: {
        // Only re-queue if previously failed; leave running/queued alone.
        status: sql`CASE WHEN ${enrichmentJobs.status} = 'failed' THEN 'queued' ELSE ${enrichmentJobs.status} END`,
        error: sql`CASE WHEN ${enrichmentJobs.status} = 'failed' THEN NULL ELSE ${enrichmentJobs.error} END`,
      },
    })
    .returning({ id: enrichmentJobs.id, status: enrichmentJobs.status });

  if (kind === "full_text") {
    await db
      .update(papers)
      .set({ fullTextStatus: "pending" })
      .where(
        and(
          eq(papers.id, paperId),
          inArray(papers.fullTextStatus, ["none", "failed"])
        )
      );
  }

  return {
    status: (job?.status as EnrichStatus) || "queued",
    jobId: job?.id,
  };
}

/**
 * How long a job may sit "running" before it's assumed abandoned (crashed
 * worker / timed-out lambda) and may be re-claimed. Must exceed the slowest
 * legitimate generation.
 */
const STALE_LOCK_MS = 3 * 60_000;

/**
 * Atomically take ownership of a job. Wins only if the job is `queued`, or is
 * `running` but its lock is stale. A job freshly claimed by a concurrent worker
 * is NOT re-claimed, so exactly one worker generates per paper.
 */
async function claimJob(jobId: number): Promise<boolean> {
  const staleBefore = new Date(Date.now() - STALE_LOCK_MS);
  const [claimed] = await db
    .update(enrichmentJobs)
    .set({
      status: "running",
      lockedAt: new Date(),
      attempts: sql`${enrichmentJobs.attempts} + 1`,
    })
    .where(
      and(
        eq(enrichmentJobs.id, jobId),
        or(
          eq(enrichmentJobs.status, "queued"),
          and(
            eq(enrichmentJobs.status, "running"),
            lt(enrichmentJobs.lockedAt, staleBefore)
          )
        )
      )
    )
    .returning({ id: enrichmentJobs.id });
  return !!claimed;
}

async function finishJob(
  jobId: number,
  status: "done" | "failed",
  error?: string
): Promise<void> {
  await db
    .update(enrichmentJobs)
    .set({ status, error: error ?? null, lockedAt: null })
    .where(eq(enrichmentJobs.id, jobId));
}

export async function processJob(jobId: number): Promise<void> {
  const [job] = await db
    .select()
    .from(enrichmentJobs)
    .where(eq(enrichmentJobs.id, jobId))
    .limit(1);
  if (!job) return;

  if (job.status === "done") return;

  // Only the worker that atomically wins the claim generates. Previously a job
  // already `running` on another worker fell through here and produced a
  // duplicate AI call — the cause of 2-3x summaries per paper. claimJob now
  // gates every status: it wins only on `queued` or a stale `running` lock.
  const ok = await claimJob(jobId);
  if (!ok) return;

  const [paper] = await db
    .select()
    .from(papers)
    .where(eq(papers.id, job.paperId))
    .limit(1);
  if (!paper) {
    await finishJob(jobId, "failed", "paper not found");
    return;
  }

  try {
    if (job.kind === "summary") {
      // Idempotent: skip if already ready.
      const [existing] = await db
        .select({ status: summaries.status })
        .from(summaries)
        .where(eq(summaries.paperId, paper.id))
        .limit(1);
      if (existing?.status === "ready") {
        await finishJob(jobId, "done");
        return;
      }

      await db
        .insert(summaries)
        .values({
          paperId: paper.id,
          tldr: "",
          summary: "",
          keyFindings: [],
          status: "pending",
        })
        .onConflictDoUpdate({
          target: summaries.paperId,
          set: { status: "pending" },
        });

      const gen = await summarizePaper(paper.title, paper.abstract, paper.id);

      await db
        .update(summaries)
        .set({
          tldr: gen.tldr,
          summary: gen.summary,
          keyFindings: gen.keyFindings,
          status: "ready",
          model: gen.model,
        })
        .where(eq(summaries.paperId, paper.id));

      await linkTags(paper.id, gen.tags);
      await finishJob(jobId, "done");
      return;
    }

    // full_text
    if (
      paper.fullTextStatus === "extracted" ||
      paper.fullTextStatus === "extracted_truncated"
    ) {
      await finishJob(jobId, "done");
      return;
    }

    if (!paper.pdfUrl) {
      await db
        .update(papers)
        .set({ fullTextStatus: "abstract_fallback", fullText: paper.abstract })
        .where(eq(papers.id, paper.id));
      await finishJob(jobId, "failed", "no pdf url");
      return;
    }

    const extracted = await extractPdfText(paper.pdfUrl);
    if (!extracted) {
      await db
        .update(papers)
        .set({
          fullTextStatus: "abstract_fallback",
          fullText: paper.abstract || null,
        })
        .where(eq(papers.id, paper.id));
      await finishJob(jobId, "failed", "pdf extract failed");
      return;
    }

    await db
      .update(papers)
      .set({
        fullText: extracted.text,
        fullTextStatus: extracted.truncated
          ? "extracted_truncated"
          : "extracted",
      })
      .where(eq(papers.id, paper.id));
    await finishJob(jobId, "done");
  } catch (err) {
    const msg = (err as Error).message;
    if (
      msg === "budget_exhausted" ||
      msg === "daily_cap" ||
      msg === "chat_reserve"
    ) {
      if (job.kind === "summary") {
        await db
          .update(summaries)
          .set({ status: "failed" })
          .where(eq(summaries.paperId, paper.id));
      }
      await finishJob(jobId, "failed", msg);
      return;
    }

    if (job.kind === "summary") {
      await db
        .update(summaries)
        .set({ status: "failed" })
        .where(eq(summaries.paperId, paper.id));
    } else {
      await db
        .update(papers)
        .set({ fullTextStatus: "failed" })
        .where(eq(papers.id, paper.id));
    }
    await finishJob(jobId, "failed", msg.slice(0, 500));
  }
}

/**
 * Enqueue and immediately process (await). Used by APIs / chat.
 */
export async function ensureSummary(paperId: number): Promise<{
  status: EnrichStatus;
  tldr?: string;
  summary?: string;
  keyFindings?: string[];
  model?: string | null;
  reason?: string;
}> {
  const [existing] = await db
    .select()
    .from(summaries)
    .where(eq(summaries.paperId, paperId))
    .limit(1);

  if (existing?.status === "ready") {
    return {
      status: "ready",
      tldr: existing.tldr,
      summary: existing.summary,
      keyFindings: existing.keyFindings ?? [],
      model: existing.model,
    };
  }

  const { jobId, status } = await enqueueJob(paperId, "summary");
  if (jobId) await processJob(jobId);

  const [row] = await db
    .select()
    .from(summaries)
    .where(eq(summaries.paperId, paperId))
    .limit(1);

  const [job] = jobId
    ? await db
        .select()
        .from(enrichmentJobs)
        .where(eq(enrichmentJobs.id, jobId))
        .limit(1)
    : [null];

  if (row?.status === "ready") {
    return {
      status: "ready",
      tldr: row.tldr,
      summary: row.summary,
      keyFindings: row.keyFindings ?? [],
      model: row.model,
    };
  }

  if (
    job?.error === "budget_exhausted" ||
    job?.error === "daily_cap" ||
    job?.error === "chat_reserve"
  ) {
    return { status: "budget_exhausted", reason: job.error };
  }

  if (row?.status === "failed" || job?.status === "failed") {
    return { status: "failed", reason: job?.error ?? "failed" };
  }

  return { status: status === "running" ? "pending" : status };
}

/**
 * Ensure full text is extracted. Awaits the job. Does not invent abstract-only
 * answers while pending — caller should wait or show preparing state.
 */
export async function ensureFullText(paperId: number): Promise<{
  status: string;
  text: string | null;
  grounding: "full_text" | "full_text_truncated" | "abstract" | "pending" | "failed";
}> {
  const [paper] = await db
    .select()
    .from(papers)
    .where(eq(papers.id, paperId))
    .limit(1);
  if (!paper) {
    return { status: "failed", text: null, grounding: "failed" };
  }

  if (
    paper.fullTextStatus === "extracted" ||
    paper.fullTextStatus === "extracted_truncated"
  ) {
    return {
      status: paper.fullTextStatus,
      text: paper.fullText,
      grounding:
        paper.fullTextStatus === "extracted_truncated"
          ? "full_text_truncated"
          : "full_text",
    };
  }

  if (paper.fullTextStatus === "abstract_fallback") {
    return {
      status: "abstract_fallback",
      text: paper.abstract,
      grounding: "abstract",
    };
  }

  const EXTRACT_TIMEOUT_MS = 45_000;
  const { jobId } = await enqueueJob(paperId, "full_text");
  if (jobId) {
    await Promise.race([
      processJob(jobId),
      new Promise<void>((resolve) =>
        setTimeout(resolve, EXTRACT_TIMEOUT_MS)
      ),
    ]);
  }

  const [updated] = await db
    .select()
    .from(papers)
    .where(eq(papers.id, paperId))
    .limit(1);

  if (
    updated?.fullTextStatus === "extracted" ||
    updated?.fullTextStatus === "extracted_truncated"
  ) {
    return {
      status: updated.fullTextStatus,
      text: updated.fullText,
      grounding:
        updated.fullTextStatus === "extracted_truncated"
          ? "full_text_truncated"
          : "full_text",
    };
  }

  if (updated?.fullTextStatus === "abstract_fallback") {
    return {
      status: "abstract_fallback",
      text: updated.abstract,
      grounding: "abstract",
    };
  }

  // Still pending after timeout (or concurrent worker) — caller must not
  // answer from abstract as if extract finished.
  if (
    updated?.fullTextStatus === "pending" ||
    updated?.fullTextStatus === "none"
  ) {
    return { status: "pending", text: null, grounding: "pending" };
  }

  return {
    status: updated?.fullTextStatus ?? "failed",
    text: updated?.abstract ?? null,
    grounding: "failed",
  };
}

export async function getEnrichmentStatus(paperId: number): Promise<{
  summary: EnrichStatus;
  fullText: string;
  summaryPayload?: {
    tldr: string;
    summary: string;
    keyFindings: string[];
    model: string | null;
  };
  reason?: string;
}> {
  const [[sum], [paper], jobs] = await Promise.all([
    db.select().from(summaries).where(eq(summaries.paperId, paperId)).limit(1),
    db
      .select({ fullTextStatus: papers.fullTextStatus })
      .from(papers)
      .where(eq(papers.id, paperId))
      .limit(1),
    db
      .select()
      .from(enrichmentJobs)
      .where(eq(enrichmentJobs.paperId, paperId)),
  ]);

  const summaryJob = jobs.find((j) => j.kind === "summary");

  let summaryStatus: EnrichStatus = "none";
  if (sum?.status === "ready") summaryStatus = "ready";
  else if (sum?.status === "pending") summaryStatus = "pending";
  else if (sum?.status === "failed") {
    if (
      summaryJob?.error === "budget_exhausted" ||
      summaryJob?.error === "daily_cap" ||
      summaryJob?.error === "chat_reserve"
    ) {
      summaryStatus = "budget_exhausted";
    } else summaryStatus = "failed";
  } else if (summaryJob?.status === "queued" || summaryJob?.status === "running") {
    summaryStatus = summaryJob.status === "running" ? "pending" : "queued";
  }

  return {
    summary: summaryStatus,
    fullText: paper?.fullTextStatus ?? "none",
    summaryPayload:
      sum?.status === "ready"
        ? {
            tldr: sum.tldr,
            summary: sum.summary,
            keyFindings: sum.keyFindings ?? [],
            model: sum.model,
          }
        : undefined,
    reason: summaryJob?.error ?? undefined,
  };
}
