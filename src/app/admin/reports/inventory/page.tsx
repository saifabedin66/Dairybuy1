import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { getAdminReportingInventorySummary } from "@/lib/services/admin-inventory-wallet-reporting";
import { buildAdminReportExportHref } from "@/lib/services/admin-report-export";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParams = Record<string, string | string[] | undefined>;
type Area = { id: string; name: string };

function param(params: SearchParams, key: string) {
  const value = params[key];
  return typeof value === "string" ? value : "";
}
function kolkataToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value])) as Record<string, string>;
  return `${values["year"]}-${values["month"]}-${values["day"]}`;
}
function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function formatUnits(value: number) {
  return new Intl.NumberFormat("en-IN").format(value);
}

export default async function AdminInventoryReportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const today = kolkataToday();
  const fromCandidate = param(params, "from");
  const toCandidate = param(params, "to");
  const fromDate = validDate(fromCandidate) ? fromCandidate : shiftDate(today, -30);
  const toDate = validDate(toCandidate) ? toCandidate : today;
  const areaCandidate = param(params, "area");
  const { supabase } = await requireAdmin();
  const areasResult = await supabase.from("service_areas").select("id,name").eq("is_active", true).order("name");
  const areaRows = (areasResult.data ?? []) as Area[];
  const areaValid = !areaCandidate || areaRows.some((area) => area.id === areaCandidate);
  const report = areaValid ? await getAdminReportingInventorySummary({ fromDate, toDate, serviceAreaId: areaCandidate || null }) : null;
  const filterError = report !== null && !report.ok && report.reason === "invalid_filters";
  const queryError = !areaValid || !!areasResult.error || (report !== null && !report.ok && !filterError);
  const rows = report?.ok ? report.data : [];
  const snapshot = rows.find((row) => row.section === "stock_snapshot");
  const movements = rows.filter((row) => row.section === "movement");
  const exportHref = buildAdminReportExportHref("inventory", { fromDate, toDate, serviceAreaId: areaCandidate || null });

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Inventory report</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Current physical stock snapshot with immutable inventory movement activity for the selected Kolkata date range. This report does not mutate stock.</p>
          </div>
          <div className="flex flex-wrap gap-4">
            <a href={exportHref} className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">Download CSV</a>
            <Link href="/admin/inventory" className="text-sm font-semibold text-sky-800 underline underline-offset-4">Open inventory operations</Link>
          </div>
        </header>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <form method="get" className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-sm font-medium text-slate-700">From date (Kolkata)<input name="from" type="date" required defaultValue={fromDate} className="min-h-11 rounded-xl border border-slate-300 px-3 text-slate-900" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">To date (Kolkata)<input name="to" type="date" required defaultValue={toDate} className="min-h-11 rounded-xl border border-slate-300 px-3 text-slate-900" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">Service area<select name="area" defaultValue={areaCandidate} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-900"><option value="">All service areas</option>{areaRows.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}</select></label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
              <button type="submit" className="inline-flex min-h-11 items-center rounded-xl bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800">Apply filters</button>
              <Link href="/admin/reports/inventory" className="text-sm font-semibold text-slate-600 underline underline-offset-4">Clear filters</Link>
              <span className="text-xs text-slate-500">Maximum range: 367 calendar days · stock snapshot is current, movements are period-based</span>
            </div>
          </form>
        </section>

        {filterError ? <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Choose a valid date range of no more than 367 calendar days.</p> : null}
        {queryError ? <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">Inventory report or filter options could not be loaded. Refresh and try again.</p> : null}
        {snapshot ? (
          <>
            <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {[
                ["Physical SKUs", snapshot.inventory_sku_count],
                ["On-hand units", snapshot.on_hand_units],
                ["Free units", snapshot.available_units],
                ["Reserved units", snapshot.reserved_units],
                ["Safety stock units", snapshot.safety_stock_units],
                ["Below safety stock", snapshot.below_safety_count],
              ].map(([label, value]) => <div key={String(label)} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-medium text-slate-600">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{formatUnits(Number(value))}</p></div>)}
            </section>
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 px-5 py-4"><h2 className="font-bold text-slate-950">Movement activity</h2><p className="mt-1 text-xs text-slate-500">Movement counts and net unit changes from inventory_movements by created date</p></div>
              {movements.length === 0 ? <p className="p-8 text-center text-sm text-slate-600">No inventory movements match this period.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500"><tr><th className="px-5 py-3">Movement type</th><th className="px-5 py-3 text-right">Records</th><th className="px-5 py-3 text-right">Net units</th></tr></thead><tbody className="divide-y divide-slate-100">{movements.map((row) => <tr key={row.movement_type}><td className="px-5 py-3 font-medium text-slate-800">{row.movement_type}</td><td className="px-5 py-3 text-right tabular-nums">{formatUnits(row.record_count)}</td><td className="px-5 py-3 text-right tabular-nums">{formatUnits(row.quantity_delta)}</td></tr>)}</tbody></table></div>}
            </section>
            <p className="mt-4 text-xs leading-5 text-slate-500">Milk supplied centrally is not treated as physical inventory. Stock totals reflect existing inventory rows; do not interpret the movement period as a historical stock snapshot.</p>
          </>
        ) : null}
      </Container>
    </main>
  );
}
