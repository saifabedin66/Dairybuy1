import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowUpRight,
  BarChart3,
  Boxes,
  MapPinned,
  ClipboardList,
  Package,
  Settings,
  ShoppingBag,
  Store,
  Tags,
  Truck,
  Users,
  Wallet,
  Banknote,
} from "lucide-react";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { getAdminReportingOrderSummary } from "@/lib/services/admin-reporting";
import { getAdminReportingSubscriptionSummary } from "@/lib/services/admin-subscription-reporting";
import { getKolkataDate } from "@/lib/services/kolkata-date";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function kolkataTimestamp() {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date());
}

function formatInrFromPaise(paise: number) {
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
  href,
  icon: Icon,
}: {
  label: string;
  value: number | string;
  detail: string;
  href: string;
  icon: LucideIcon;
}) {
  return (
    <Link href={href} className="group rounded-2xl border border-slate-200/80 bg-white p-5 no-underline shadow-[0_5px_22px_rgba(15,23,42,0.035)] transition duration-200 hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-[0_12px_28px_rgba(2,132,199,0.10)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-slate-600">{label}</p>
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700 transition group-hover:bg-sky-100">
          <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
        </span>
      </div>
      <p className="mt-3 text-3xl font-bold tracking-tight text-slate-950 tabular-nums">{value}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-xs leading-5 text-slate-500">{detail}</p>
        <ArrowUpRight aria-hidden="true" size={16} className="shrink-0 text-sky-700 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
      </div>
    </Link>
  );
}

function ModuleLink({
  href,
  title,
  description,
  icon: Icon,
}: {
  href: string;
  title: string;
  description: string;
  icon: LucideIcon;
}) {
  return (
    <Link
      href={href}
      className="group flex min-h-36 flex-col rounded-2xl border border-slate-200/80 bg-white p-5 no-underline shadow-[0_5px_22px_rgba(15,23,42,0.025)] transition duration-200 hover:-translate-y-0.5 hover:border-sky-200 hover:shadow-[0_12px_28px_rgba(2,132,199,0.09)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex size-10 items-center justify-center rounded-xl border border-sky-100 bg-gradient-to-br from-sky-50 to-pink-50 text-sky-700">
          <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
        </span>
        <ArrowUpRight aria-hidden="true" size={17} className="text-slate-300 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-sky-700" />
      </div>
      <h2 className="mt-4 text-base font-bold text-slate-950">{title}</h2>
      <p className="mt-1 text-sm leading-6 text-slate-600">{description}</p>
    </Link>
  );
}

export default async function AdminHomePage() {
  const { supabase } = await requireAdmin();
  const today = getKolkataDate();
  const todayFilters = { fromDate: today, toDate: today };

  const [ordersResult, scheduledResult, failedResult, orderDay, subscriptionDay] = await Promise.all([
    supabase
      .from("orders")
      .select("id", { count: "exact", head: true })
      .eq("order_type", "one_time")
      .in("status", ["pending_confirmation", "confirmed", "processing", "out_for_delivery"]),
    supabase
      .from("subscription_deliveries")
      .select("id", { count: "exact", head: true })
      .in("status", ["scheduled", "assigned", "out_for_delivery"]),
    supabase
      .from("subscription_deliveries")
      .select("id", { count: "exact", head: true })
      .eq("status", "failed"),
    getAdminReportingOrderSummary(todayFilters),
    getAdminReportingSubscriptionSummary(todayFilters),
  ]);

  const metricsError = ordersResult.error || scheduledResult.error || failedResult.error;
  const orderDayData = orderDay.ok ? orderDay.data : null;
  const subscriptionDayData = subscriptionDay.ok ? subscriptionDay.data : null;
  const todayError = !orderDayData || !subscriptionDayData;

  return (
    <main className="db-page min-h-[70vh] py-7 sm:py-9">
      <Container className="max-w-7xl">
        <header className="mb-7 overflow-hidden rounded-3xl border border-sky-100 bg-gradient-to-br from-sky-50 via-white to-pink-50 p-5 shadow-[0_12px_36px_rgba(15,23,42,0.045)] sm:p-7">
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div className="max-w-2xl">
              <p className="inline-flex items-center gap-2 rounded-full border border-sky-100 bg-white/80 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-sky-800">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-500" />
                Dairybuy · Operations workspace
              </p>
              <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
                Admin dashboard
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Your operational overview for orders, deliveries and daily business performance.
              </p>
              <p className="mt-3 text-xs font-medium text-slate-500">Updated {kolkataTimestamp()} · Kolkata time</p>
            </div>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 no-underline shadow-sm transition hover:border-sky-200 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600"
            >
              View customer website
              <ArrowUpRight aria-hidden="true" size={16} />
            </Link>
          </div>
        </header>

        <section aria-label="Live operations overview" className="grid gap-3 sm:grid-cols-3">
          <Metric label="Open one-time orders" value={metricsError ? "—" : ordersResult.count ?? 0} detail="Open order queue" href="/admin/orders" icon={ShoppingBag} />
          <Metric label="Upcoming deliveries" value={metricsError ? "—" : scheduledResult.count ?? 0} detail="Subscription delivery queue" href="/admin/subscription-deliveries" icon={Truck} />
          <Metric label="Failed deliveries" value={metricsError ? "—" : failedResult.count ?? 0} detail="Needs operations review" href="/admin/subscription-deliveries" icon={ClipboardList} />
        </section>

        {metricsError ? (
          <p role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Some live counts are temporarily unavailable. The dash indicates unavailable data, not a zero count. Open the relevant module to inspect its queue.
          </p>
        ) : null}

        <section aria-label="Today at a glance" className="mt-9">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-700">Daily performance</p>
              <h2 className="mt-1 text-xl font-bold text-slate-950">Today at a glance</h2>
              <p className="mt-1 max-w-3xl text-sm leading-6 text-slate-600">
                Kolkata business date {today}. Amounts are gross value in integer paise converted to rupees, not cash collected unless shown as package COD.
              </p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <Metric label="One-time orders placed" value={orderDayData ? orderDayData.created_order_count : "—"} detail={orderDayData ? `Gross ${formatInrFromPaise(orderDayData.created_order_value_paise)}` : "Unavailable"} href="/admin/orders" icon={ShoppingBag} />
            <Metric label="One-time orders delivered" value={orderDayData ? orderDayData.delivered_order_count : "—"} detail={orderDayData ? `Gross ${formatInrFromPaise(orderDayData.delivered_order_value_paise)}` : "Unavailable"} href="/admin/orders" icon={Package} />
            <Metric label="Subscription deliveries" value={subscriptionDayData ? subscriptionDayData.delivery_count : "—"} detail={subscriptionDayData ? `${subscriptionDayData.delivered_delivery_count} delivered · ${subscriptionDayData.scheduled_delivery_count} scheduled · ${subscriptionDayData.failed_delivery_count} failed` : "Unavailable"} href="/admin/subscription-deliveries" icon={Truck} />
            <Metric label="Package COD collected" value={subscriptionDayData ? formatInrFromPaise(subscriptionDayData.package_cod_collected_paise) : "—"} detail={subscriptionDayData ? `${subscriptionDayData.package_cod_collection_count} collection(s)` : "Unavailable"} href="/admin/cod" icon={Banknote} />
            <Metric label="Refund wallet credits" value={subscriptionDayData ? formatInrFromPaise(subscriptionDayData.wallet_refund_credit_paise) : "—"} detail={subscriptionDayData ? `${subscriptionDayData.wallet_refund_credit_count} credit(s)` : "Unavailable"} href="/admin/subscription-refunds" icon={Wallet} />
          </div>
        </section>

        {todayError ? (
          <p role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Some today-in-review figures are temporarily unavailable. The dash indicates unavailable data, not a zero count. Open Reports for date-filtered totals.
          </p>
        ) : null}

        <section aria-label="Quick actions" className="mt-8 grid gap-3 sm:grid-cols-3">
          <Link href="/admin/orders" className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm font-semibold text-sky-900 no-underline transition hover:border-sky-300 hover:bg-sky-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600">
            Review one-time orders <ArrowUpRight aria-hidden="true" size={17} />
          </Link>
          <Link href="/admin/subscription-deliveries" className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 no-underline transition hover:border-sky-200 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600">
            Manage delivery runs <ArrowUpRight aria-hidden="true" size={17} />
          </Link>
          <Link href="/admin/reports" className="flex min-h-14 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-semibold text-slate-800 no-underline transition hover:border-sky-200 hover:bg-sky-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-600">
            View business reports <ArrowUpRight aria-hidden="true" size={17} />
          </Link>
        </section>

        <section className="mt-10">
          <div className="mb-4">
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-sky-700">Workspace</p>
            <h2 className="mt-1 text-xl font-bold text-slate-950">Operations modules</h2>
            <p className="mt-1 text-sm text-slate-600">
              Protected workspaces for day-to-day operations and financial review.
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <ModuleLink href="/admin/orders" title="One-time orders" description="Review COD orders, filter by date, delivery slot, area and status, and open order details." icon={ShoppingBag} />
            <ModuleLink href="/admin/subscription-deliveries" title="Subscription deliveries" description="Inspect generated delivery runs, customer delivery details and guarded dispatch outcomes." icon={Truck} />
            <ModuleLink href="/admin/customers" title="Customers" description="Search customer accounts and review contact details and recent account activity." icon={Users} />
            <ModuleLink href="/admin/catalogue" title="Catalogue" description="Manage product categories, products, variants, pack sizes and image references." icon={Package} />
            <ModuleLink href="/admin/vendors" title="Vendors" description="Manage internal supplier records and vendor-to-product mappings." icon={Store} />
            <ModuleLink href="/admin/service-areas" title="Service areas" description="Manage active delivery zones and their unique six-digit customer pincodes." icon={MapPinned} />
            <ModuleLink href="/admin/delivery-slots" title="Delivery slots" description="Manage delivery windows, order cutoffs and cancellation deadlines in Asia/Kolkata time." icon={Truck} />
            <ModuleLink href="/admin/pricing" title="Vendor pricing" description="Review current and historical vendor rates and effective pricing." icon={Tags} />
            <ModuleLink href="/admin/inventory" title="Physical inventory" description="Record receipts, audited stock adjustments and review available and reserved stock. Milk remains outside this physical-stock ledger." icon={Boxes} />
            <ModuleLink href="/admin/cod" title="COD & cash" description="Review cash collection, verification, discrepancies and handover records." icon={Banknote} />
            <ModuleLink href="/admin/subscription-refunds" title="Refunds" description="Review subscription cancellation calculations and approved customer wallet credits." icon={Wallet} />
            <ModuleLink href="/admin/subscription-vendor-settlements" title="Vendor settlements" description="Review vendor-change surcharge collections, wallet-credit approvals and cash handovers." icon={Banknote} />
            <ModuleLink href="/admin/reports" title="Reports & analytics" description="Review order, subscription, product, delivery, inventory, COD and wallet reporting with financial measures kept distinct." icon={BarChart3} />
            <ModuleLink href="/admin/settings" title="Settings inventory" description="Inspect reviewed stored settings and their runtime ownership. This page is read-only." icon={Settings} />
          </div>
        </section>

        <section className="mt-9 rounded-2xl border border-sky-100 bg-gradient-to-r from-sky-50 to-pink-50 p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-white text-sky-700 shadow-sm">
              <Store aria-hidden="true" size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-950">Dairybuy operating model</h2>
              <p className="mt-2 text-sm leading-6 text-slate-700">
                Dairybuy is centrally managed: vendors are internal suppliers, not customer-facing sellers. Customer orders, subscriptions, delivery outcomes, COD collections and wallet credits remain separate operational and financial records. Admin does not expose staff-role creation or unrestricted settings editing.
              </p>
            </div>
          </div>
        </section>
      </Container>
    </main>
  );
}
