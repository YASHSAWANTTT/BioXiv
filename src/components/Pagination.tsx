import Link from "next/link";

export function Pagination({
  page,
  totalPages,
  makeHref,
}: {
  page: number;
  totalPages: number;
  makeHref: (page: number) => string;
}) {
  if (totalPages <= 1) return null;

  return (
    <nav className="mt-10 flex items-center justify-center gap-3 text-[14px]">
      {page > 1 ? (
        <Link
          href={makeHref(page - 1)}
          className="rounded-full border border-hairline bg-surface px-4 py-1.5 transition active:scale-95 hover:border-foreground/25"
        >
          ← Prev
        </Link>
      ) : (
        <span className="rounded-full border border-hairline px-4 py-1.5 text-muted/40">
          ← Prev
        </span>
      )}

      <span className="text-muted">
        Page {page} of {totalPages}
      </span>

      {page < totalPages ? (
        <Link
          href={makeHref(page + 1)}
          className="rounded-full border border-hairline bg-surface px-4 py-1.5 transition active:scale-95 hover:border-foreground/25"
        >
          Next →
        </Link>
      ) : (
        <span className="rounded-full border border-hairline px-4 py-1.5 text-muted/40">
          Next →
        </span>
      )}
    </nav>
  );
}
