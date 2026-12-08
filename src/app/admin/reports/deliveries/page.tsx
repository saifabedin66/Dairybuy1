import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { getAdminReportingDeliverySummary } from "@/lib/services/admin-delivery-reporting";
import { buildAdminReportExportHref } from "@/lib/services/admin-report-export";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParams = Record<string, string | string[] | undefined>;
type Option = { id: string; name: string };

function param(params: SearchParams, key: string) {
  const value = params[key];
  return typeof value === "string" ? value : "";
}

function kolkataToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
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

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  pending_confirmation: "Pending confirmation",
  confirmed: "Confirmed",
  processing: "Processing",
  out_for_delivery: "Out for delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
  failed: "Failed",
  scheduled: "Scheduled",
  assigned: "Assigned",
  skipped: "Skipped",
};

export default async function AdminDeliveriesReportPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const today = kolkataToday();
  const fromCandidate = param(params, "from");
  const toCandidate = param(params, "to");
  const fromDate = validDate(fromCandidate) ? fromCandidate : shiftDate(today, -30);
  const toDate = validDate(toCandidate) ? toCandidate : today;
  const areaCandidate = param(params, "area");
  const slotCandidate = param(params, "slot");

  const { supabase } = await requireAdmin();
  const [areasResult, slotsResult] = await Promise.all([
    supabase.from("service_areas").select("id,name").eq("is_active", true).order("name"),
    supabase.from("delivery_slots").select("id,label").eq("is_active", true).order("start_time"),
  ]);
  const filters = {
    fromDate,
    toDate,
    serviceAreaId: areaCandidate || null,
    deliverySlotId: slotCandidate || null,
  };
  const report = await getAdminReportingDeliverySummary(filters);
  const invalidFilter = !report.ok && report.reason === "invalid_filters";
  const queryError = !report.ok && !invalidFilter;
  const areas = (areasResult.data ?? []) as Option[];
  const slots = (slotsResult.data ?? []).map((slot) => ({ id: slot.id, name: slot.label }));
  const dimensionError =
    !!areasResult.error ||
    !!slotsResult.error ||
    (!!areaCandidate && !areas.some((area) => area.id === areaCandidate)) ||
    (!!slotCandidate && !slots.some((slot) => slot.id === slotCandidate));
  const exportHref = buildAdminReportExportHref("deliveries", filters);
  const rows = report.ok ? report.data : [];
  const total = rows.reduce((sum, row) => sum + row.delivery_count, 0);

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Delivery report</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Delivery outcomes by scheduled delivery date, service area and slot. One-time orders and subscription delivery records stay separate.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a href={exportHref} className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">Download CSV</a>
            <Link href="/admin/reports" className="text-sm font-semibold text-sky-800 underline underline-offset-4">Back to Reports</Link>
          </div>
        </header>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              From date (Kolkata)
              <input name="from" type="date" required defaultValue={fromDate} className="min-h-11 rounded-xl border border-slate-300 px-3 text-slate-900" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              To date (Kolkata)
              <input name="to" type="date" required defaultValue={toDate} className="min-h-11 rounded-xl border border-slate-300 px-3 text-slate-900" />
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Service area
              <select name="area" defaultValue={areaCandidate} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">All active areas</option>
                {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Delivery slot
              <select name="slot" defaultValue={slotCandidate} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">All active slots</option>
                {slots.map((slot) => <option key={slot.id} value={slot.id}>{slot.name}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
              <button type="submit" className="inline-flex min-h-11 items-center rounded-xl bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800">Apply filters</button>
              <Link href="/admin/reports/deliveries" className="text-sm font-semibold text-slate-600 underline underline-offset-4">Clear filters</Link>
              <span className="text-xs text-slate-500">Maximum range: 367 calendar days · Live database query</span>
            </div>
          </form>
        </section>

        {invalidFilter ? <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Choose a valid date range of no more than 367 calendar days.</p> : null}
        {queryError || dimensionError ? <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">Delivery report data or filter options could not be loaded. Refresh and try again.</p> : null}

        {report.ok ? (
          <>
            <section className="mb-6 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm font-medium text-slate-600">Delivery records</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{total}</p>
                <p className="mt-1 text-xs text-slate-500">Scheduled date cohort, both channels</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm font-medium text-slate-600">One-time orders</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{rows.filter((row) => row.sales_channel === "one_time").reduce((sum, row) => sum + row.delivery_count, 0)}</p>
                <p className="mt-1 text-xs text-slate-500">Excludes subscription-generated orders</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-5">
                <p className="text-sm font-medium text-slate-600">Subscription deliveries</p>
                <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{rows.filter((row) => row.sales_channel === "subscription").reduce((sum, row) => sum + row.delivery_count, 0)}</p>
                <p className="mt-1 text-xs text-slate-500">One row per scheduled subscription delivery</p>
              </div>
            </section>
            {rows.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">No delivery records match the selected filters.</div>
            ) : (
              <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="font-bold text-slate-950">Delivery outcomes</h2>
                  <p className="mt-1 text-xs text-slate-500">Source statuses are preserved; skipped subscription deliveries are not classified as cancelled.</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr><th className="px-5 py-3">Channel</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Count</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {rows.map((row) => (
                        <tr key={row.sales_channel + row.delivery_status}>
                          <td className="px-5 py-3 font-medium text-slate-800">{row.sales_channel === "one_time" ? "One-time orders" : "Subscription deliveries"}</td>
                          <td className="px-5 py-3 text-slate-700">{STATUS_LABELS[row.delivery_status] ?? row.delivery_status}</td>
                          <td className="px-5 py-3 text-right font-semibold tabular-nums text-slate-950">{row.delivery_count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}
          </>
        ) : null}
      </Container>
    </main>
  );
}
