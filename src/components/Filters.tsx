"use client";

import { useRouter, useSearchParams } from "next/navigation";

const QUICK_SUBJECTS = 8;

export function Filters({
  categories,
  tags,
}: {
  categories: { name: string; count: number }[];
  tags: { name: string; slug: string; count: number }[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const activeCategory = params.get("category") ?? "";
  const activeTag = params.get("tag") ?? "";
  const activeSort = params.get("sort") === "new" ? "new" : "hot";
  const hasSearch = !!params.get("q");

  function setParam(key: string, value: string | null) {
    const next = new URLSearchParams(params.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    // Changing subject invalidates a topic that may not apply there.
    if (key === "category") next.delete("tag");
    next.delete("page");
    router.push(`/?${next.toString()}`);
  }

  function clearAll() {
    router.push("/");
  }

  const quick = categories.slice(0, QUICK_SUBJECTS);
  const rest = categories.slice(QUICK_SUBJECTS);
  const activeInRest =
    activeCategory && !quick.some((c) => c.name === activeCategory);

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[13px] font-medium uppercase tracking-[0.04em] text-muted">
          Sort
        </span>
        <button
          onClick={() => setParam("sort", null)}
          className={`rounded-full border px-3 py-1.5 text-[13px] transition active:scale-95 ${
            activeSort === "hot"
              ? "border-accent bg-accent text-accent-contrast"
              : "border-hairline bg-surface text-muted hover:text-foreground"
          }`}
        >
          Hot
        </button>
        <button
          onClick={() => setParam("sort", "new")}
          className={`rounded-full border px-3 py-1.5 text-[13px] transition active:scale-95 ${
            activeSort === "new"
              ? "border-accent bg-accent text-accent-contrast"
              : "border-hairline bg-surface text-muted hover:text-foreground"
          }`}
        >
          New
        </button>
      </div>

      <div className="space-y-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-[13px] font-medium uppercase tracking-[0.04em] text-muted">
            Subjects
          </h2>
          {(activeCategory || activeTag || hasSearch || activeSort === "new") && (
            <button
              onClick={clearAll}
              className="text-[13px] text-accent transition active:scale-95"
            >
              Clear filters
            </button>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <Chip
            active={!activeCategory}
            onClick={() => setParam("category", null)}
            label="All"
          />
          {quick.map((c) => (
            <Chip
              key={c.name}
              active={c.name === activeCategory}
              onClick={() =>
                setParam(
                  "category",
                  c.name === activeCategory ? null : c.name
                )
              }
              label={c.name}
              count={c.count}
            />
          ))}
        </div>

        {rest.length > 0 && (
          <div className="relative inline-block">
            <select
              value={activeInRest ? activeCategory : ""}
              onChange={(e) => setParam("category", e.target.value || null)}
              className="appearance-none rounded-full border border-hairline bg-surface py-1.5 pl-3.5 pr-8 text-[13px] text-foreground outline-none transition focus:border-accent focus:ring-2 focus:ring-accent/25"
              aria-label="More subjects"
            >
              <option value="">More subjects…</option>
              {rest.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name} ({c.count})
                </option>
              ))}
            </select>
            <svg
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted"
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              aria-hidden
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </div>
        )}
      </div>

      {activeCategory && tags.length > 0 && (
        <div className="space-y-2.5">
          <h2 className="text-[13px] font-medium uppercase tracking-[0.04em] text-muted">
            Topics in {activeCategory}
          </h2>
          <div className="flex flex-wrap gap-2">
            {tags.map((t) => {
              const active = t.slug === activeTag;
              return (
                <Chip
                  key={t.slug}
                  active={active}
                  onClick={() => setParam("tag", active ? null : t.slug)}
                  label={t.name}
                  count={t.count}
                />
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Chip({
  active,
  onClick,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count?: number;
}) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full border px-3 py-1.5 text-[13px] transition active:scale-95 ${
        active
          ? "border-accent bg-accent text-accent-contrast"
          : "border-hairline bg-surface text-muted hover:text-foreground"
      }`}
    >
      {label}
      {typeof count === "number" && (
        <span className="ml-1.5 opacity-50">{count}</span>
      )}
    </button>
  );
}
