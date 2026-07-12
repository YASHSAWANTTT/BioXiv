import Link from "next/link";
import { getUserId, clerkEnabled } from "@/lib/auth";
import { getUserSettings } from "@/lib/user-settings";
import { CitationFormatPicker } from "@/components/CitationFormatPicker";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  if (!clerkEnabled) {
    return (
      <div className="rounded-[18px] border border-hairline bg-surface p-12 text-center">
        <h1 className="text-[22px] font-semibold tracking-apple">
          Accounts are disabled
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted">
          Set your Clerk keys in <code className="rounded bg-surface-2 px-1.5 py-0.5 text-[13px]">.env.local</code> to enable
          sign-in and per-user settings.
        </p>
      </div>
    );
  }

  const userId = await getUserId();
  if (!userId) {
    return (
      <div className="rounded-[18px] border border-hairline bg-surface p-12 text-center">
        <h1 className="text-[22px] font-semibold tracking-apple">
          Sign in to manage your settings
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-[14px] text-muted">
          Use the Sign in button in the header. Browsing and reading work without
          an account.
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

  const settings = await getUserSettings(userId);

  return (
    <div className="mx-auto max-w-2xl space-y-10">
      <div>
        <h1 className="text-[28px] font-semibold tracking-apple">Settings</h1>
        <p className="mt-1 text-[15px] text-muted">
          Preferences for your account.
        </p>
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-[17px] font-semibold">Preferred citation format</h2>
          <p className="mt-0.5 text-[14px] text-muted">
            The default format used by the Cite button on every paper.
          </p>
        </div>
        <CitationFormatPicker initial={settings.citationFormat} />
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-[17px] font-semibold">Subscription</h2>
          <p className="mt-0.5 text-[14px] text-muted">
            Manage your plan and billing.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-[18px] border border-hairline bg-surface p-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold">Free plan</span>
              <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[12px] font-medium capitalize text-accent">
                {settings.subscriptionTier}
              </span>
            </div>
            <p className="mt-0.5 text-[13px] text-muted">
              Full access to the feed, reading, and chat.
            </p>
          </div>
          <button
            type="button"
            disabled
            title="Coming soon"
            className="cursor-not-allowed rounded-full border border-hairline px-4 py-1.5 text-[14px] text-muted opacity-60"
          >
            Manage subscription — coming soon
          </button>
        </div>
      </section>
    </div>
  );
}
