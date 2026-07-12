import { NextRequest, NextResponse } from "next/server";
import { getEnrichmentStatus } from "@/lib/enrich";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const paperId = Number(new URL(req.url).searchParams.get("paperId"));
  if (!paperId) {
    return NextResponse.json({ error: "paperId required" }, { status: 400 });
  }
  const status = await getEnrichmentStatus(paperId);
  return NextResponse.json(status);
}
