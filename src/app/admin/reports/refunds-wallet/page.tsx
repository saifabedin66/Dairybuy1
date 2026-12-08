import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { getAdminReportingRefundsWalletSummary } from "@/lib/services/admin-inventory-wallet-reporting";
import { buildAdminReportExportHref } from "@/lib/services/admin-report-export";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParams = Record<string, string | string[] | undefined>;
function param(params: SearchParams, key: string) { const value = params[key]; return typeof value === "string" ? value : ""; }
function kolkataToday() {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value])) as Record<string, string>;
  return `${values["year"]}-${values["month"]}-${values["day"]}`;
}
function shiftDate(value: string, days: number) { const date = new Date(`${value}T00:00:00.000Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); }
function validDate(value: string) { if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false; const date = new Date(`${value}T00:00:00.000Z`); return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value; }
function formatInr(paise: number) { return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(paise / 100); }

export default async function AdminRefundsWalletReportPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  await requireAdmin();
  const today = kolkataToday();
  const fromCandidate = param(params, "from");
  const toCandidate = param(params, "to");
  const fromDate = validDate(fromCandidate) ? fromCandidate : shiftDate(today, -30);
  const toDate = validDate(toCandidate) ? toCandidate : today;
  const report = await getAdminReportingRefundsWalletSummary({ fromDate, toDate });
  const filterError = !report.ok && report.reason === "invalid_filters";
  const queryError = !report.ok && !filterError;
  const data = report.ok ? report.data : null;
  const exportHref = buildAdminReportExportHref("refunds-wallet", { fromDate, toDate });

  const metrics = data ? [
    ["Refund requests", String(data.refund_request_count), "Requests created in the selected period"],
    ["Pending requests", String(data.pending_request_count), "Awaiting Primary Admin review"],
    ["Approved requests", String(data.approved_request_count), formatInr(data.approved_request_amount_paise) + " requested amount"],
    ["Rejected requests", String(data.rejected_request_count), formatInr(data.rejected_request_amount_paise) + " requested amount"],
    ["Wallet credits", String(data.wallet_credit_count), formatInr(data.wallet_credit_paise) + " credited in period"],
    ["Wallet debits", String(data.wallet_debit_count), formatInr(data.wallet_debit_paise) + " redeemed in period"],
    ["Current wallet liability", formatInr(data.current_wallet_liability_paise), "Current point-in-time customer wallet balances"],
    ["Ledger reconciliation delta", formatInr(data.wallet_reconciliation_delta_paise), "Current balances minus lifetime immutable ledger net"],
  ] : [];

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-sky-700 uppercase">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">Refunds & wallet report</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Refund request activity and non-withdrawable wallet ledger totals. Wallet credits are internal Dairybuy credits, not cash refunds or bank/UPI payouts.</p>
          </div>
          <div className="flex flex-wrap gap-4">
            <a href={exportHref} className="inline-flex min-h-10 items-center rounded-xl bg-sky-700 px-4 text-sm font-semibold text-white no-underline hover:bg-sky-800">Download CSV</a>
            <Link href="/admin/subscription-refunds" className="text-sm font-semibold text-sky-800 underline underline-offset-4">Open refund operations</Link>
          </div>
        </header>
        <section className="mb-6 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
          <form method="get" className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-sm font-medium text-slate-700">From date (Kolkata)<input name="from" type="date" required defaultValue={fromDate} className="min-h-11 rounded-xl border border-slate-300 px-3 text-slate-900" /></label>
            <label className="grid gap-1 text-sm font-medium text-slate-700">To date (Kolkata)<input name="to" type="date" required defaultValue={toDate} className="min-h-11 rounded-xl border border-slate-300 px-3 text-slate-900" /></label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><button type="submit" className="inline-flex min-h-11 items-center rounded-xl bg-sky-700 px-5 text-sm font-semibold text-white hover:bg-sky-800">Apply filters</button><Link href="/admin/reports/refunds-wallet" className="text-sm font-semibold text-slate-600 underline underline-offset-4">Clear filters</Link><span className="text-xs text-slate-500">Maximum range: 367 calendar days</span></div>
          </form>
        </section>
        {filterError ? <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Choose a valid date range of no more than 367 calendar days.</p> : null}
        {queryError ? <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">Refund and wallet reporting data could not be loaded. Refresh and try again.</p> : null}
        {data ? (
          <>
            <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {metrics.map(([label,value,detail]) => <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5"><p className="text-sm font-medium text-slate-600">{label}</p><p className="mt-2 text-2xl font-bold tabular-nums text-slate-950">{value}</p><p className="mt-1 text-xs text-slate-500">{detail}</p></div>)}
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5">
              <h2 className="font-bold text-slate-950">Metric definitions</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-slate-600">
                <li>Request counts and requested amounts use refund request creation date; status is the current status, not historical status-at-period-end.</li>
                <li>Wallet credit/debit activity uses wallet transaction creation date. Credits from approved subscription refunds remain non-withdrawable wallet value.</li>
                <li>Current wallet liability is the sum of current wallet account balances, independent of the selected activity period.</li>
                <li>Ledger reconciliation delta equals current wallet balances minus lifetime ledger net. A non-zero value requires investigation.</li>
                <li>No cash, bank or UPI payout is represented by these figures.</li>
              </ul>
              <p className="mt-4 text-sm font-semibold text-slate-800">Lifetime ledger net: {formatInr(data.lifetime_wallet_ledger_net_paise)}</p>
            </section>
          </>
        ) : null}
      </Container>
    </main>
  );
}
