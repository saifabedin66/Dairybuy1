import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { buildAdminReportExportHref } from "@/lib/services/admin-report-export";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { getAdminReportingProductSummary } from "@/lib/services/admin-product-reporting";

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

function formatInr(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function formatQuantity(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value);
}

export default async function AdminProductsReportPage({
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
  const exportHref = buildAdminReportExportHref("products", filters);
  const report = await getAdminReportingProductSummary(filters);
  const invalidFilter = !report.ok && report.reason === "invalid_filters";
  const queryError = !report.ok && !invalidFilter;
  const areas = (areasResult.data ?? []) as Option[];
  const slots = (slotsResult.data ?? []).map((slot) => ({ id: slot.id, name: slot.label }));
  const dimensionError =
    !!areasResult.error ||
    !!slotsResult.error ||
    (!!areaCandidate && !areas.some((area) => area.id === areaCandidate)) ||
    (!!slotCandidate && !slots.some((slot) => slot.id === slotCandidate));
  const rows = report.ok ? report.data : [];

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Products report</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Product mix from frozen order and subscription item snapshots. One-time orders and subscription per-delivery quantities are shown separately.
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
              <Link href="/admin/reports/products" className="text-sm font-semibold text-slate-600 underline underline-offset-4">Clear filters</Link>
              <span className="text-xs text-slate-500">Maximum range: 367 calendar days</span>
            </div>
          </form>
        </section>

        {invalidFilter || dimensionError ? (
          <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            The selected date range or filter is invalid. Choose valid dates, service area and delivery slot.
          </p>
        ) : null}
        {queryError || areasResult.error || slotsResult.error ? (
          <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
            Product report data could not be loaded. Refresh the page and try again.
          </p>
        ) : null}

        {report.ok ? (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5">
              <div>
                <h2 className="text-lg font-bold text-slate-950">Product performance</h2>
                <p className="mt-1 text-sm text-slate-600">Created-date cohort · {rows.length} product groups</p>
              </div>
              <span className="text-xs text-slate-500">Live database query · INR values from integer paise</span>
            </div>
            {rows.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">No product lines found for these filters.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[900px] text-left text-sm">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Sales channel</th>
                      <th className="px-4 py-3 font-semibold">Product / variant</th>
                      <th className="px-4 py-3 font-semibold">Pack</th>
                      <th className="px-4 py-3 text-right font-semibold">Lines</th>
                      <th className="px-4 py-3 text-right font-semibold">Units / delivery</th>
                      <th className="px-4 py-3 text-right font-semibold">Litres / delivery</th>
                      <th className="px-4 py-3 text-right font-semibold">Product value</th>
                      <th className="px-4 py-3 text-right font-semibold">Fallback lines</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {rows.map((row) => (
                      <tr key={`${row.sales_channel}:${row.product_name}:${row.variant_name}:${row.pack_size ?? ""}`}>
                        <td className="px-4 py-3 align-top">
                          <span className="font-semibold text-slate-800">
                            {row.sales_channel === "one_time" ? "One-time order" : "Subscription / delivery"}
                          </span>
                        </td>
                        <td className="px-4 py-3 align-top">
                          <p className="font-semibold text-slate-950">{row.product_name}</p>
                          <p className="mt-1 text-xs text-slate-500">{row.variant_name}</p>
                        </td>
                        <td className="px-4 py-3 align-top text-slate-700">{row.pack_size ?? "—"}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">{row.line_count}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">{formatQuantity(row.item_quantity)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">{formatQuantity(row.quantity_litres)}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-950">{formatInr(row.line_value_paise)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-700">{row.fallback_value_line_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        ) : null}

        <section className="mt-6 rounded-2xl border border-sky-100 bg-sky-50 p-5">
          <h2 className="text-sm font-bold text-sky-950">How to read this report</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-sky-900">
            <li>One-time product value removes separately recorded delivery fees from the frozen line total. Historical pre-split rows retain their original inclusive item-price snapshot because a separate fee was not stored.</li>
            <li>Subscription quantities and value are per-delivery baselines from frozen subscription-item prices; they are not multiplied by plan days or presented as package COD cash.</li>
            <li>Generated subscription delivery orders are excluded from the one-time cohort, preventing a second count of subscription products.</li>
            <li>Fallback lines use the frozen per-delivery unit price multiplied by quantity when a legacy subscription line total is absent.</li>
            <li>Current catalogue names and prices are never used to rewrite historical product performance.</li>
          </ul>
        </section>
      </Container>
    </main>
  );
}
