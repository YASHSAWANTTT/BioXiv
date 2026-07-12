import { Suspense } from "react";
import {
  getFeed,
  getCategories,
  getPopularTags,
  getBookmarkedPaperIds,
} from "@/lib/queries";
import { getUserId, clerkEnabled } from "@/lib/auth";
import { PaperCard } from "@/components/PaperCard";
import { Filters } from "@/components/Filters";
import { SearchBar } from "@/components/SearchBar";
import { Pagination } from "@/components/Pagination";

export const dynamic = "force-dynamic";

type SearchParams = { [key: string]: string | string[] | undefined };

function str(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}

export default async function FeedPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const sp = await searchParams;
  const page = Number(str(sp.page)) || 1;
  const category = str(sp.category);
  const tag = str(sp.tag);
  const q = str(sp.q);
  const sort = str(sp.sort) === "new" ? "new" : "hot";

  const [feed, categories, tags, userId] = await Promise.all([
    getFeed({ page, category, tag, q, sort }),
    getCategories(),
    // Topics only make sense inside a subject — keep the global feed uncluttered.
    category ? getPopularTags(8, category) : Promise.resolve([]),
    getUserId(),
  ]);

  const bookmarkedIds = userId
    ? await getBookmarkedPaperIds(
        userId,
        feed.papers.map((p) => p.id)
      )
    : new Set<number>();

  function makeHref(nextPage: number): string {
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (tag) params.set("tag", tag);
    if (q) params.set("q", q);
    if (sort === "new") params.set("sort", "new");
    if (nextPage > 1) params.set("page", String(nextPage));
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
  }

  return (
    <div className="space-y-10">
      <section className="mx-auto max-w-2xl space-y-5 text-center">
        <h1 className="text-[40px] font-semibold leading-[1.08] tracking-apple sm:text-[52px]">
          Scan biology, faster.
        </h1>
        <p className="text-[19px] leading-snug text-muted">
          Plain-language AI summaries of the latest bioRxiv &amp; medRxiv
          preprints. Browse, search, and chat with any paper — no account
          required.
        </p>
        <Suspense fallback={<div className="h-12" />}>
          <SearchBar />
        </Suspense>
      </section>

      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Suspense fallback={null}>
            <Filters categories={categories} tags={tags} />
          </Suspense>
        </div>

        <div className="text-[13px] text-muted">
          {feed.total} paper{feed.total === 1 ? "" : "s"}
          {q ? ` matching “${q}”` : ""}
          {category ? ` in ${category}` : ""}
          {tag
            ? ` · ${tags.find((t) => t.slug === tag)?.name ?? tag.replace(/-/g, " ")}`
            : ""}
        </div>

        {feed.papers.length === 0 ? (
          <EmptyState />
        ) : (
          <div className="grid gap-4">
            {feed.papers.map((p) => (
              <PaperCard
                key={p.id}
                paper={p}
                bookmarked={bookmarkedIds.has(p.id)}
                authEnabled={clerkEnabled}
              />
            ))}
          </div>
        )}

        <Pagination
          page={feed.page}
          totalPages={feed.totalPages}
          makeHref={makeHref}
        />
      </div>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="rounded-[18px] border border-hairline bg-surface p-12 text-center">
      <p className="text-foreground">No papers found.</p>
      <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted">
        Run the seed script (<code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">npm run seed</code>) to pull recent preprints
        and generate summaries, or clear your filters.
      </p>
    </div>
  );
}
