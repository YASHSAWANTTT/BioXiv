import { NextRequest, NextResponse } from "next/server";
import { db } from "@/db";
import { papers } from "@/db/schema";
import { eq } from "drizzle-orm";
import { ensureSummary, getEnrichmentStatus } from "@/lib/enrich";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

async function resolvePaperId(body: {
  paperId?: number;
  doi?: string;
}): Promise<number | null> {
  if (typeof body.paperId === "number") return body.paperId;
  if (body.doi) {
    const [row] = await db
      .select({ id: papers.id })
      .from(papers)
      .where(eq(papers.biorxivDoi, body.doi))
      .limit(1);
    return row?.id ?? null;
  }
  return null;
}

/** Enqueue + await summary generation (idempotent if already ready). */
export async function POST(req: NextRequest) {
  let body: { paperId?: number; doi?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }

  const paperId = await resolvePaperId(body);
  if (!paperId) {
    return NextResponse.json({ error: "paper not found" }, { status: 404 });
  }

  const result = await ensureSummary(paperId);
  return NextResponse.json(result);
}

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const paperId = Number(url.searchParams.get("paperId"));
  if (!paperId) {
    return NextResponse.json({ error: "paperId required" }, { status: 400 });
  }
  const status = await getEnrichmentStatus(paperId);
  return NextResponse.json(status);
}
