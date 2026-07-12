import Link from "next/link";
import { requireAdmin } from "@/lib/admin";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdmin();

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium uppercase tracking-[0.04em] text-muted">
            Internal
          </p>
          <h1 className="mt-1 text-[28px] font-semibold tracking-apple">
            Admin
          </h1>
        </div>
        <nav className="flex gap-4 text-[14px]">
          <Link
            href="/admin"
            className="text-muted transition-colors hover:text-foreground"
          >
            Overview
          </Link>
          <Link
            href="/admin/settings"
            className="text-muted transition-colors hover:text-foreground"
          >
            Settings
          </Link>
        </nav>
      </div>
      {children}
    </div>
  );
}
