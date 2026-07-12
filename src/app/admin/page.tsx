import { getAdminStats } from "@/lib/admin-stats";

export const dynamic = "force-dynamic";

function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function pct(part: number, whole: number): string {
  if (whole <= 0) return "0%";
  return `${Math.min(100, Math.round((part / whole) * 100))}%`;
}

export default async function AdminOverviewPage() {
  const stats = await getAdminStats();
  const spentPct = pct(stats.spend.totalCents, stats.spend.budgetCents);

  return (
    <div className="space-y-12">
      <section className="space-y-4">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          AI spend
        </h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <Metric
            label="Spent"
            value={dollars(stats.spend.totalCents)}
            hint={`${spentPct} of ${dollars(stats.spend.budgetCents)} budget`}
          />
          <Metric
            label="Remaining"
            value={dollars(Math.max(0, stats.spend.remainingCents))}
          />
          <Metric label="Last 24h" value={dollars(stats.spend.last24hCents)} />
          <Metric label="Last 7d" value={dollars(stats.spend.last7dCents)} />
        </div>

        <div className="grid gap-8 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[13px] text-muted">By provider</h3>
            <SimpleTable
              headers={["Provider", "Calls", "Cost"]}
              rows={stats.spend.byProvider.map((r) => [
                r.provider,
                String(r.count),
                dollars(r.cents),
              ])}
            />
          </div>
          <div>
            <h3 className="mb-2 text-[13px] text-muted">By kind</h3>
            <SimpleTable
              headers={["Kind", "Calls", "Cost"]}
              rows={stats.spend.byKind.map((r) => [
                r.kind,
                String(r.count),
                dollars(r.cents),
              ])}
            />
          </div>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          Catalog &amp; enrichment
        </h2>
        <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <Metric label="Papers" value={String(stats.catalog.papers)} />
          <Metric
            label="Views"
            value={String(stats.engagement.totalViews)}
          />
          <Metric
            label="Votes"
            value={String(stats.engagement.totalVotes)}
          />
          <Metric
            label="Bookmarks"
            value={String(stats.engagement.bookmarks)}
          />
        </div>
        <div className="grid gap-8 sm:grid-cols-2">
          <div>
            <h3 className="mb-2 text-[13px] text-muted">Summaries</h3>
            <SimpleTable
              headers={["Status", "Count"]}
              rows={stats.catalog.summariesByStatus.map((r) => [
                r.status,
                String(r.count),
              ])}
            />
          </div>
          <div>
            <h3 className="mb-2 text-[13px] text-muted">Full text</h3>
            <SimpleTable
              headers={["Status", "Count"]}
              rows={stats.catalog.fullTextByStatus.map((r) => [
                r.status,
                String(r.count),
              ])}
            />
          </div>
        </div>
        <div>
          <h3 className="mb-2 text-[13px] text-muted">Enrichment jobs</h3>
          <SimpleTable
            headers={["Status", "Count"]}
            rows={stats.jobs.byStatus.map((r) => [
              r.status,
              String(r.count),
            ])}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          Chat quota
        </h2>
        <div className="grid gap-6 sm:grid-cols-3">
          <Metric
            label="Users who chatted"
            value={String(stats.chat.usersUsed)}
          />
          <Metric
            label="Questions used"
            value={String(stats.chat.questionsUsed)}
          />
          <Metric
            label="Limit / user"
            value={String(stats.chat.limitPerUser)}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          API keys
        </h2>
        <p className="text-[14px] text-muted">
          DeepSeek: {stats.keysConfigured.deepseek ? "configured" : "missing"}
          {" · "}
          Anthropic:{" "}
          {stats.keysConfigured.anthropic ? "configured" : "missing"}
        </p>
        <p className="text-[13px] text-muted">
          Effective settings source:{" "}
          {stats.settings
            .map((s) => `${s.key.replace(/_/g, " ")}=${s.source}`)
            .join(" · ")}
        </p>
      </section>

      <section className="space-y-4">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          Recent AI usage
        </h2>
        <SimpleTable
          headers={["When", "Kind", "Provider", "Model", "¢", "Paper"]}
          rows={stats.spend.recent.map((r) => [
            r.createdAt.toISOString().replace("T", " ").slice(0, 19),
            r.kind,
            r.provider,
            r.model,
            String(r.estimatedCents),
            r.paperId != null ? String(r.paperId) : "—",
          ])}
          empty="No AI usage recorded yet."
        />
      </section>

      <section className="space-y-4">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          Recent failed jobs
        </h2>
        <SimpleTable
          headers={["When", "Kind", "Paper", "Error"]}
          rows={stats.jobs.recentFailed.map((r) => [
            r.createdAt.toISOString().replace("T", " ").slice(0, 19),
            r.kind,
            String(r.paperId),
            (r.error ?? "—").slice(0, 80),
          ])}
          empty="No failed jobs."
        />
      </section>
    </div>
  );
}

function Metric({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div>
      <p className="text-[13px] text-muted">{label}</p>
      <p className="mt-1 text-[24px] font-semibold tracking-apple">{value}</p>
      {hint && <p className="mt-0.5 text-[12px] text-muted">{hint}</p>}
    </div>
  );
}

function SimpleTable({
  headers,
  rows,
  empty,
}: {
  headers: string[];
  rows: string[][];
  empty?: string;
}) {
  if (rows.length === 0) {
    return (
      <p className="text-[14px] text-muted">{empty ?? "No data."}</p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[320px] text-left text-[13px]">
        <thead>
          <tr className="border-b border-hairline text-muted">
            {headers.map((h) => (
              <th key={h} className="py-2 pr-4 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-b border-hairline/60">
              {row.map((cell, j) => (
                <td key={j} className="py-2 pr-4 align-top text-foreground/90">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
