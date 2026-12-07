import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import {
  ADMIN_SETTINGS,
  ADMIN_SETTING_KEYS,
  formatAdminSettingValue,
} from "@/lib/services/admin-settings-catalog";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function updatedAt(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

export default async function AdminSettingsPage() {
  const { supabase } = await requireAdmin();
  const { data, error } = await supabase
    .from("app_settings")
    .select("key,value,updated_at")
    .in("key", [...ADMIN_SETTING_KEYS])
    .order("key", { ascending: true });

  const rows = new Map((data ?? []).map((row) => [row.key, row] as const));

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-6xl">
        <header className="mb-7">
          <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">
            Dairybuy · Primary Admin
          </p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
            Settings inventory
          </h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Reviewed, non-secret values currently stored in app_settings. This page is read-only.
          </p>
        </header>

        <section className="mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <h2 className="text-sm font-bold text-amber-950">Important: stored value is not necessarily the active setting</h2>
          <p className="mt-1 text-sm leading-6 text-amber-900">
            Several settings are currently defined directly in application code. These database values are shown for inventory and comparison only; changing them here is not possible and they must not be treated as the runtime source of truth.
          </p>
        </section>

        {error ? (
          <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
            Stored settings could not be loaded. Refresh the page or check Admin database access.
          </p>
        ) : null}

        <section aria-label="Reviewed settings" className="grid gap-4 lg:grid-cols-2">
          {ADMIN_SETTINGS.map((setting) => {
            const row = rows.get(setting.key);
            const displayValue = row
              ? formatAdminSettingValue(setting.key, row.value)
              : null;

            return (
              <article key={setting.key} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.12em] text-sky-700">{setting.area}</p>
                    <h2 className="mt-1 text-lg font-bold text-slate-950">{setting.label}</h2>
                  </div>
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs font-semibold text-slate-600">
                    Read-only
                  </span>
                </div>
                <p className="mt-4 text-2xl font-bold tabular-nums text-slate-950">
                  {displayValue ?? (row ? "Invalid stored value" : "Not present")}
                </p>
                <dl className="mt-4 grid gap-2 border-t border-slate-100 pt-3 text-sm">
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Key</dt>
                    <dd className="font-mono text-xs text-slate-700">{setting.key}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Owner</dt>
                    <dd className="font-medium text-slate-800">{setting.owner}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-slate-500">Last stored update</dt>
                    <dd className="text-right text-slate-700">{row ? updatedAt(row.updated_at) : "—"}</dd>
                  </div>
                </dl>
                <p className="mt-3 rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600">
                  {setting.runtimeNote}
                </p>
              </article>
            );
          })}
        </section>

        <p className="mt-6 text-xs leading-5 text-slate-500">
          Unknown keys and unreviewed JSON values are deliberately excluded. Service areas, delivery slots, vendor pricing, catalogue, stock and COD remain in their dedicated Admin modules.
        </p>
      </Container>
    </main>
  );
}
