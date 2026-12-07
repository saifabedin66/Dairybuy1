import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { buildAdminReportExportHref } from "@/lib/services/admin-report-export";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { getAdminReportingSubscriptionSummary } from "@/lib/services/admin-subscription-reporting";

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

function Metric({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm font-medium text-slate-600">{label}</p>
      <p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{value}</p>
      <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
    </article>
  );
}

export default async function AdminSubscriptionsReportPage({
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
  const exportHref = buildAdminReportExportHref("subscriptions", filters);
  const report = await getAdminReportingSubscriptionSummary(filters);
  const invalidFilter = !report.ok && report.reason === "invalid_filters";
  const queryError = !report.ok && !invalidFilter;
  const areas = (areasResult.data ?? []) as Option[];
  const slots = (slotsResult.data ?? []).map((slot) => ({ id: slot.id, name: slot.label }));
  const dimensionError =
    !!areasResult.error ||
    !!slotsResult.error ||
    (!!areaCandidate && !areas.some((area) => area.id === areaCandidate)) ||
    (!!slotCandidate && !slots.some((slot) => slot.id === slotCandidate));
  const data = report.ok ? report.data : null;

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Subscriptions report</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Subscription lifecycle, package COD collections, delivery outcomes and approved wallet refund credits. Each figure uses its own labelled business-date cohort.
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
              <Link href="/admin/reports/subscriptions" className="text-sm font-semibold text-slate-600 underline underline-offset-4">Clear filters</Link>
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
            Subscription report data could not be loaded. Refresh the page and try again.
          </p>
        ) : null}

        {data ? (
          <>
            <section aria-label="Subscription lifecycle" className="mb-7">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-950">Subscription lifecycle</h2>
                <span className="text-xs text-slate-500">Created during selected period · current status snapshot</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                <Metric label="Subscriptions created" value={String(data.subscription_count)} detail="Each subscription counted once by created timestamp" />
                <Metric label="Active" value={String(data.active_count)} detail="Current status of the created cohort" />
                <Metric label="Paused" value={String(data.paused_count)} detail="Current status of the created cohort" />
                <Metric label="Cancelled" value={String(data.cancelled_count)} detail="Current status of the created cohort" />
                <Metric label="Completed" value={String(data.completed_count)} detail="Current status of the created cohort" />
                <Metric label="Pending payment" value={String(data.pending_payment_count)} detail="Current status of the created cohort" />
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <Metric label="Legacy per-delivery billing" value={String(data.legacy_subscription_count)} detail="Historical billing model; not treated as prepaid package cash" />
                <Metric label="Prepaid package COD billing" value={String(data.prepaid_subscription_count)} detail="Full-package collection model, collected once on first actual delivery" />
              </div>
            </section>

            <section className="mb-7">
              <h2 className="mb-3 text-lg font-bold text-slate-950">Package COD collections</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Metric label="Package collections recorded" value={String(data.package_cod_collection_count)} detail="Actual full-package cash collections in the selected collection-time cohort" />
                <Metric label="Package COD cash recorded" value={formatInr(data.package_cod_collected_paise)} detail="Authoritative package collection ledger; one collection per prepaid subscription" />
              </div>
            </section>

            <section className="mb-7">
              <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
                <h2 className="text-lg font-bold text-slate-950">Subscription delivery outcomes</h2>
                <span className="text-xs text-slate-500">Delivery business date · subscription delivery rows only</span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <Metric label="Delivery records" value={String(data.delivery_count)} detail="Generated subscription deliveries, not parent subscriptions" />
                <Metric label="Scheduled" value={String(data.scheduled_delivery_count)} detail="Awaiting dispatch" />
                <Metric label="Assigned" value={String(data.assigned_delivery_count)} detail="Assigned for delivery" />
                <Metric label="Out for delivery" value={String(data.out_for_delivery_delivery_count)} detail="Currently in delivery" />
                <Metric label="Delivered" value={String(data.delivered_delivery_count)} detail="Completed delivery records" />
                <Metric label="Skipped" value={String(data.skipped_delivery_count)} detail="Skipped subscription delivery records" />
                <Metric label="Failed" value={String(data.failed_delivery_count)} detail="Failed subscription delivery records" />
              </div>
            </section>

            <section className="mb-7">
              <h2 className="mb-3 text-lg font-bold text-slate-950">Wallet refund credits</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <Metric label="Approved wallet credits" value={String(data.wallet_refund_credit_count)} detail="Approved subscription refunds with a persisted wallet credit ledger entry" />
                <Metric label="Wallet credit amount" value={formatInr(data.wallet_refund_credit_paise)} detail="Non-withdrawable customer credit · not a cash or bank payout" />
              </div>
            </section>
          </>
        ) : (
          <p className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-600">
            Subscription report metrics are unavailable for this filter selection.
          </p>
        )}

        <section className="rounded-2xl border border-sky-100 bg-sky-50 p-5">
          <h2 className="text-sm font-bold text-sky-950">Cohort and reconciliation rules</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-sky-900">
            <li>Subscription lifecycle counts use subscriptions created timestamp in Asia/Kolkata and show current status, not historical status-at-period-end.</li>
            <li>Package COD uses the unique package cash collection ledger and counts the full package once, not once per delivery.</li>
            <li>Delivery outcomes use subscription delivery business dates and do not count the parent subscription as a delivery.</li>
            <li>Wallet refund amounts include only approved, persisted wallet credit transactions; wallet credit is not cash payout.</li>
          </ul>
        </section>

        <div className="mt-6 flex flex-wrap gap-4 text-sm font-semibold">
          <Link href="/admin/subscription-deliveries" className="text-sky-800 underline underline-offset-4">Open subscription delivery operations</Link>
          <Link href="/admin/subscription-refunds" className="text-sky-800 underline underline-offset-4">Open subscription refund review</Link>
        </div>
      </Container>
    </main>
  );
}
