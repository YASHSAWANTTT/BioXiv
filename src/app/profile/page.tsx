import Link from "next/link";
import { getBookmarkedPapers } from "@/lib/queries";
import { getUserId, clerkEnabled } from "@/lib/auth";
import { PaperCard } from "@/components/PaperCard";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  if (!clerkEnabled) {
    return (
      <div className="rounded-[18px] border border-hairline bg-surface p-12 text-center">
        <h1 className="text-[22px] font-semibold tracking-apple">
          Accounts are disabled
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted">
          Set <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY</code> and{" "}
          <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">CLERK_SECRET_KEY</code> in <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">.env.local</code> to enable
          sign-in and saved papers.
        </p>
      </div>
    );
  }

  const userId = await getUserId();

  if (!userId) {
    return (
      <div className="rounded-[18px] border border-hairline bg-surface p-12 text-center">
        <h1 className="text-[22px] font-semibold tracking-apple">
          Sign in to see your saved papers
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted">
          Use the Sign in button in the header. Everything else on BioXiv works
          without an account.
        </p>
        <Link
          href="/"
          className="mt-5 inline-block text-[14px] font-medium text-accent transition active:scale-95"
        >
          ← Back to feed
        </Link>
      </div>
    );
  }

  const papers = await getBookmarkedPapers(userId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-[28px] font-semibold tracking-apple">Saved papers</h1>
        <p className="mt-1 text-[15px] text-muted">
          {papers.length} paper{papers.length === 1 ? "" : "s"} you&apos;ve
          bookmarked.
        </p>
      </div>

      {papers.length === 0 ? (
        <div className="rounded-[18px] border border-hairline bg-surface p-12 text-center">
          <p className="text-muted">Nothing saved yet.</p>
          <Link
            href="/"
            className="mt-2 inline-block text-[14px] font-medium text-accent transition active:scale-95"
          >
            Browse the feed →
          </Link>
        </div>
      ) : (
        <div className="grid gap-4">
          {papers.map((p) => (
            <PaperCard
              key={p.id}
              paper={p}
              bookmarked
              authEnabled={clerkEnabled}
            />
          ))}
        </div>
      )}
    </div>
  );
}
