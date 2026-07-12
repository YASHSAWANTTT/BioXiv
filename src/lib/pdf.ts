/**
 * Download a preprint PDF and extract its plain text. Returns null on any
 * failure (bad URL, network error, unparseable PDF) so the caller can fall back
 * to the abstract without aborting the ingestion run.
 */

// pdf-parse is CommonJS. Its index.js has a debug harness that only runs when
// imported as the main module (module.parent is falsy) — importing it here
// keeps that dormant, and `serverExternalPackages` keeps it out of the bundle.
import pdfParse from "pdf-parse";

const MAX_PDF_BYTES = 25 * 1024 * 1024; // 25 MB safety cap
/** Prefer coverage for grounding; mark extracted_truncated when sliced. */
export const MAX_TEXT_CHARS = 500_000;

export interface PdfExtractResult {
  text: string;
  truncated: boolean;
}

export async function extractPdfText(
  pdfUrl: string
): Promise<PdfExtractResult | null> {
  try {
    const res = await fetch(pdfUrl, {
      headers: {
        Accept: "application/pdf",
        // bioRxiv rejects requests without a browser-like UA.
        "User-Agent":
          "Mozilla/5.0 (compatible; BioXivBot/1.0; +https://example.com)",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.includes("pdf") && !contentType.includes("octet-stream")) {
      // Not actually a PDF (e.g. an HTML interstitial).
      return null;
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > MAX_PDF_BYTES) return null;

    const parsed = await pdfParse(buf);
    const text = (parsed.text ?? "")
      // Postgres text columns can't store NUL, and PDF extraction often emits
      // stray control characters. Strip C0 controls except tab/newline/CR.
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
      .replace(/\s+\n/g, "\n")
      .trim();
    if (!text) return null;

    if (text.length > MAX_TEXT_CHARS) {
      return { text: text.slice(0, MAX_TEXT_CHARS), truncated: true };
    }
    return { text, truncated: false };
  } catch {
    return null;
  }
}

/**
 * Build a stable chat context window from stored full text: head + tail so
 * late discussion/limitations are not silently dropped.
 */
export function headTailContext(
  text: string,
  headChars = 80_000,
  tailChars = 40_000
): string {
  if (text.length <= headChars + tailChars) return text;
  const head = text.slice(0, headChars);
  const tail = text.slice(-tailChars);
  return `${head}\n\n[...middle of paper omitted for context window...]\n\n${tail}`;
}
