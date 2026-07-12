import { getAllSettings } from "@/lib/settings";
import { AdminSettingsForm } from "@/components/AdminSettingsForm";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
  const settings = await getAllSettings();

  return (
    <div className="max-w-xl space-y-6">
      <div>
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">
          Live settings
        </h2>
        <p className="mt-2 text-[14px] text-muted">
          Values saved here are stored in Postgres and override{" "}
          <code className="text-foreground/80">.env</code> until changed.
          Leaving a field blank keeps the current effective value.
        </p>
      </div>
      <AdminSettingsForm settings={settings} />
    </div>
  );
}
