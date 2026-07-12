import { NextRequest, NextResponse } from "next/server";
import { ensureFullText } from "@/lib/enrich";

export const runtime = "nodejs";
export const maxDuration = 120;
export const dynamic = "force-dynamic";

/** Await PDF extract for a paper (accuracy-first). */
export async function POST(req: NextRequest) {
  let body: { paperId?: number };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  if (typeof body.paperId !== "number") {
    return NextResponse.json({ error: "paperId required" }, { status: 400 });
  }

  const result = await ensureFullText(body.paperId);
  return NextResponse.json(result);
}
