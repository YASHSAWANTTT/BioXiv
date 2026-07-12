import { NextRequest, NextResponse } from "next/server";
import { runIngest } from "@/lib/ingest";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";

function authorized(req: NextRequest): boolean {
  const secret = process.env.INGEST_SECRET;
  if (!secret) return true;
  const url = new URL(req.url);
  if (url.searchParams.get("secret") === secret) return true;
  const header = req.headers.get("authorization");
  return header === `Bearer ${secret}`;
}

async function handle(req: NextRequest) {
  if (!authorized(req)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const days = Number(url.searchParams.get("days")) || 14;
  const limit = Number(url.searchParams.get("limit")) || 50;
  // Catalog-first defaults: skip PDF + skip AI unless explicitly requested.
  const skipPdf = url.searchParams.get("skipPdf") !== "0";
  const enrichSummary = url.searchParams.get("enrichSummary") === "1";

  try {
    const result = await runIngest({
      days,
      limitPerServer: limit,
      skipPdf,
      enrichSummary,
      log: (m) => console.log("[ingest]", m),
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    console.error("[ingest] fatal", err);
    return NextResponse.json(
      { ok: false, error: (err as Error).message },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  return handle(req);
}
export async function POST(req: NextRequest) {
  return handle(req);
}
