import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import {
  getAdminReportingOrderSummary,
  type AdminReportOrderStatus,
} from "@/lib/services/admin-reporting";
import type { AdminReportingOrderFilters } from "@/lib/services/admin-reporting-filters";
import { buildAdminCodReportHref } from "@/lib/services/admin-report-export";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParams = Record<string, string | string[] | undefined>;
type Option = { id: string; name: string };

const ORDER_STATUSES: { value: AdminReportOrderStatus; label: string }[] = [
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

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-2 text-2xl font-bold tracking-tight text-slate-950 tabular-nums">{value}</p>
      <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
    </section>
  );
}

export default async function AdminReportsPage({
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
  const statusCandidate = param(params, "status");
  const status = ORDER_STATUSES.some((item) => item.value === statusCandidate)
    ? (statusCandidate as AdminReportOrderStatus)
    : null;

  const { supabase } = await requireAdmin();
  const [areasResult, slotsResult] = await Promise.all([
    supabase.from("service_areas").select("id,name").eq("is_active", true).order("name"),
    supabase.from("delivery_slots").select("id,label").eq("is_active", true).order("start_time"),
  ]);

  const filters: AdminReportingOrderFilters = {
    fromDate,
    toDate,
    serviceAreaId: areaCandidate || null,
    deliverySlotId: slotCandidate || null,
    status,
  };
  const report = await getAdminReportingOrderSummary(filters);
  const filterError = !report.ok && report.reason === "invalid_filters";
  const queryError = !report.ok && !filterError;
  const areas = (areasResult.data ?? []) as Option[];
  const slots = (slotsResult.data ?? []).map((slot) => ({ id: slot.id, name: slot.label }));
  const selectedAreaValid = !areaCandidate || areas.some((area) => area.id === areaCandidate);
  const selectedSlotValid = !slotCandidate || slots.some((slot) => slot.id === slotCandidate);
  const hasDimensionError = !!areasResult.error || !!slotsResult.error || !selectedAreaValid || !selectedSlotValid;
  const codReportHref = buildAdminCodReportHref({
    fromDate,
    toDate,
    serviceAreaId: areaCandidate && selectedAreaValid ? areaCandidate : null,
  });

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Reports</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
              A date-filtered overview of one-time order value. Amounts show gross order value before wallet settlement; they are not cash collected.
            </p>
          </div>
          <Link href={codReportHref} className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-sky-800 no-underline hover:bg-slate-50">
            Open COD reconciliation
          </Link>
        </header>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
            <label className="grid gap-1 text-sm font-medium text-slate-700">
              Order status
              <select name="status" defaultValue={status ?? ""} className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-slate-900">
                <option value="">All statuses</option>
                {ORDER_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-5">
              <button type="submit" className="inline-flex min-h-11 items-center rounded-xl bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800">Apply filters</button>
              <Link href="/admin/reports" className="text-sm font-semibold text-slate-600 underline underline-offset-4">Clear filters</Link>
              <span className="text-xs text-slate-500">Maximum range: 367 calendar days · Live database query</span>
            </div>
          </form>
        </section>

        {filterError ? (
          <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            The selected date range or filter is invalid. Choose a valid range of no more than 367 calendar days and try again.
          </p>
        ) : null}
        {queryError || hasDimensionError ? (
          <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
            Some report data or filter options could not be loaded. Refresh the page or open the source operational module.
          </p>
        ) : null}

        {report.ok ? (
          <>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-slate-950">One-time order summary</h2>
              <span className="text-xs text-slate-500">Excludes subscription package billing</span>
            </div>
            <section aria-label="One-time order summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <Metric label="Orders created" value={String(report.data.created_order_count)} detail="Orders created in the selected Kolkata date range" />
              <Metric label="Created gross value" value={formatInr(report.data.created_order_value_paise)} detail="Subtotal plus delivery fee, before wallet settlement" />
              <Metric label="Orders delivered" value={String(report.data.delivered_order_count)} detail="Delivered orders by delivery date in the selected range" />
              <Metric label="Delivered gross value" value={formatInr(report.data.delivered_order_value_paise)} detail="Subtotal plus delivery fee, before wallet settlement" />
            </section>
          </>
        ) : null}

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Orders & sales report</h2>
              <p className="mt-1 text-sm text-slate-600">Review created orders by current status and delivered orders by delivery date.</p>
            </div>
            <Link href="/admin/reports/orders" className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">
              Open orders report
            </Link>
          </div>
        </section>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Subscriptions report</h2>
              <p className="mt-1 text-sm text-slate-600">Review subscription lifecycle, package COD collected once, delivery outcomes and approved wallet credits.</p>
            </div>
            <Link href="/admin/reports/subscriptions" className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">
              Open subscriptions report
            </Link>
          </div>
        </section>
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Products report</h2>
              <p className="mt-1 text-sm text-slate-600">Review historical product and variant mix, with one-time and subscription per-delivery figures separated.</p>
            </div>
            <Link href="/admin/reports/products" className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">
              Open products report
            </Link>
          </div>
        </section>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-950">COD & cash reconciliation</h2>
              <p className="mt-1 text-sm text-slate-600">Open the existing authoritative COD collection ledger and closeout summary. Recorded, verified, unverified and unrecorded cash remain distinct; date and valid service-area filters are carried across.</p>
            </div>
            <Link href={codReportHref} className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">Open COD reconciliation</Link>
          </div>
        </section>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Inventory report</h2>
              <p className="mt-1 text-sm text-slate-600">Review current physical stock, safety-stock exceptions and immutable movement activity.</p>
            </div>
            <Link href="/admin/reports/inventory" className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">Open inventory report</Link>
          </div>
        </section>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Refunds & wallet report</h2>
              <p className="mt-1 text-sm text-slate-600">Review refund decisions, wallet credits/debits and current wallet liability reconciliation.</p>
            </div>
            <Link href="/admin/reports/refunds-wallet" className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">Open refunds & wallet</Link>
          </div>
        </section>

        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Delivery report</h2>
              <p className="mt-1 text-sm text-slate-600">Review one-time and subscription delivery outcomes separately by scheduled date, area and slot.</p>
            </div>
            <Link href="/admin/reports/deliveries" className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">
              Open delivery report
            </Link>
          </div>
        </section>

        <section className="mt-7 rounded-2xl border border-sky-100 bg-sky-50 p-5">
          <h2 className="text-sm font-bold text-sky-950">Financial metric definitions</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-sky-900">
            <li>Gross order value is not the same as cash recorded or cash verified.</li>
            <li>Wallet credits are non-withdrawable customer credit, not a cash refund.</li>
            <li>COD collection and closeout figures remain in the existing COD reconciliation module.</li>
            <li>Subscription package collections and wallet/refund figures are shown separately in the subscriptions report; product mix is not cash reconciliation.</li>
          </ul>
        </section>
      </Container>
    </main>
  );
}
