import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { buildAdminReportExportHref } from "@/lib/services/admin-report-export";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { getAdminReportingOrderSummary } from "@/lib/services/admin-reporting";
import { getAdminReportingOrderStatusBreakdown } from "@/lib/services/admin-order-status-reporting";
import type { AdminReportOrderStatus } from "@/lib/services/admin-reporting-filters";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParams = Record<string, string | string[] | undefined>;
type Option = { id: string; name: string };

const STATUSES: { value: AdminReportOrderStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "pending_confirmation", label: "Pending confirmation" },
  { value: "confirmed", label: "Confirmed" },
  { value: "processing", label: "Processing" },
  { value: "out_for_delivery", label: "Out for delivery" },
  { value: "delivered", label: "Delivered" },
  { value: "cancelled", label: "Cancelled" },
  { value: "failed", label: "Failed" },
];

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

function formatInr(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export default async function AdminOrdersReportPage({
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
  const exportHref = buildAdminReportExportHref("orders", filters);
  const [statusReport, summaryReport] = await Promise.all([
    getAdminReportingOrderStatusBreakdown(filters),
    getAdminReportingOrderSummary(filters),
  ]);
  const invalidFilter = [statusReport, summaryReport].some(
    (report) => !report.ok && report.reason === "invalid_filters",
  );
  const queryError = [statusReport, summaryReport].some(
    (report) => !report.ok && report.reason !== "invalid_filters",
  );
  const areas = (areasResult.data ?? []) as Option[];
  const slots = (slotsResult.data ?? []).map((slot) => ({ id: slot.id, name: slot.label }));
  const dimensionError =
    !!areasResult.error ||
    !!slotsResult.error ||
    (!!areaCandidate && !areas.some((area) => area.id === areaCandidate)) ||
    (!!slotCandidate && !slots.some((slot) => slot.id === slotCandidate));

  const rows = statusReport.ok ? statusReport.data : [];
  const createdCount = rows.reduce((sum, row) => sum + row.order_count, 0);
  const createdValue = rows.reduce((sum, row) => sum + row.gross_order_value_paise, 0);
  const deliveredCount = summaryReport.ok ? summaryReport.data.delivered_order_count : 0;
  const deliveredValue = summaryReport.ok ? summaryReport.data.delivered_order_value_paise : 0;
  const byStatus = new Map(rows.map((row) => [row.order_status, row]));
  const reportAvailable = statusReport.ok && summaryReport.ok;

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Orders & sales</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              One-time order cohorts with created-date and delivery-date definitions kept separate. Gross order value is before wallet settlement, not cash collected.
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
              <Link href="/admin/reports/orders" className="text-sm font-semibold text-slate-600 underline underline-offset-4">Clear filters</Link>
              <span className="text-xs text-slate-500">Maximum range: 367 calendar days</span>
            </div>
          </form>
        </section>

        {invalidFilter || dimensionError ? (
          <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            The selected date range or filter is invalid. Choose valid dates, service area and delivery slot.
          </p>
        ) : null}
        {queryError ? (
          <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
            Order report data could not be loaded. Refresh the page and try again.
          </p>
        ) : null}

        <section aria-label="Order cohort metrics" className="mb-7 grid gap-3 sm:grid-cols-2">
          <article className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-medium text-slate-600">Orders created in selected period</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{reportAvailable ? createdCount : "—"}</p>
            <p className="mt-1 text-sm text-slate-500">Gross value: {reportAvailable ? formatInr(createdValue) : "Unavailable"} · grouped by current status</p>
          </article>
          <article className="rounded-2xl border border-slate-200 bg-white p-5">
            <p className="text-sm font-medium text-slate-600">Orders delivered in selected period</p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{reportAvailable ? deliveredCount : "—"}</p>
            <p className="mt-1 text-sm text-slate-500">Gross value: {reportAvailable ? formatInr(deliveredValue) : "Unavailable"} · grouped by delivery date</p>
          </article>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="mb-4">
            <h2 className="text-lg font-bold text-slate-950">Created orders by current status</h2>
            <p className="mt-1 text-xs leading-5 text-slate-500">
              This is a current-status snapshot of one-time orders created during the selected Kolkata date range. Status may change after the report is viewed.
            </p>
          </div>
          {!statusReport.ok ? (
            <p className="py-6 text-sm text-slate-500">The order status breakdown is unavailable for this filter selection.</p>
          ) : rows.length === 0 ? (
            <p className="py-6 text-sm text-slate-500">No one-time orders were created in this period for the selected filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="px-3 py-3 font-semibold">Current status</th>
                    <th className="px-3 py-3 text-right font-semibold">Orders</th>
                    <th className="px-3 py-3 text-right font-semibold">Gross order value</th>
                  </tr>
                </thead>
                <tbody>
                  {STATUSES.map((status) => {
                    const row = byStatus.get(status.value);
                    return (
                      <tr key={status.value} className="border-b border-slate-100 last:border-0">
                        <td className="px-3 py-3 font-medium text-slate-800">{status.label}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{row?.order_count ?? 0}</td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatInr(row?.gross_order_value_paise ?? 0)}</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-200 font-bold">
                    <td className="px-3 py-3">Total</td>
                    <td className="px-3 py-3 text-right tabular-nums">{createdCount}</td>
                    <td className="px-3 py-3 text-right tabular-nums">{formatInr(createdValue)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </section>

        <section className="mt-6 rounded-2xl border border-sky-100 bg-sky-50 p-5">
          <h2 className="text-sm font-bold text-sky-950">How to read these figures</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-sky-900">
            <li>Created cohort uses the order creation timestamp converted to Asia/Kolkata.</li>
            <li>Delivered cohort uses the order delivery business date and delivered status.</li>
            <li>Gross order value is subtotal plus delivery fee before wallet settlement.</li>
            <li>COD recorded/verified cash is reconciled separately in the COD report; subscription package billing is excluded here.</li>
          </ul>
        </section>
      </Container>
    </main>
  );
}
