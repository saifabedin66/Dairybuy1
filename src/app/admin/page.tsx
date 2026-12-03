import Link from "next/link";
import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { isAdminOrOwner } from "@/lib/services/auth-service";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function Metric({
  label,
  value,
  detail,
}: {
  label: string;
  value: number | string;
  detail: string;
}) {
  return (
    <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-[#64748B]">{label}</p>
      <p className="mt-2 text-3xl font-bold tracking-tight text-[#141923] tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-xs text-[#64748B]">{detail}</p>
    </section>
  );
}

function ModuleLink({
  href,
  title,
  description,
}: {
  href: string;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group rounded-2xl border border-[#E2E8F0] bg-white p-5 no-underline shadow-sm transition hover:border-[#7DD3FC] hover:bg-[#F0F9FF]/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0284C7]"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-base font-bold text-[#141923]">{title}</h2>
        <span aria-hidden="true" className="text-lg text-[#0284C7] transition-transform group-hover:translate-x-1">→</span>
      </div>
      <p className="mt-2 text-sm leading-6 text-[#64748B]">{description}</p>
      <span className="mt-4 inline-flex min-h-10 items-center text-sm font-semibold text-[#0284C7]">
        Open module
      </span>
    </Link>
  );
}

export default async function AdminHomePage() {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/admin");

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login?next=/admin");

  const { data: roles, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);

  if (roleError || !(roles ?? []).some((entry) => isAdminOrOwner(entry.role))) {
    redirect("/account");
  }

  const [ordersResult, scheduledResult, failedResult] = await Promise.all([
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
  ]);

  const metricsError = ordersResult.error || scheduledResult.error || failedResult.error;

  return (
    <main className="db-page min-h-[70vh] py-(--section-y)">
      <Container className="max-w-6xl">
        <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#0284C7] uppercase">
              Dairybuy · Operations
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#141923] sm:text-4xl">
              Admin dashboard
            </h1>
            <p className="mt-2 text-sm text-[#64748B]">
              Daily order and subscription delivery overview
            </p>
          </div>
          <Link
            href="/account"
            className="inline-flex min-h-10 items-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#334155] no-underline hover:bg-[#F8FAFC]"
          >
            Back to account
          </Link>
        </header>

        <section aria-label="Operations overview" className="grid gap-3 sm:grid-cols-3">
          <Metric
            label="Open one-time orders"
            value={metricsError ? "—" : ordersResult.count ?? 0}
            detail="Placed, confirmed and in preparation"
          />
          <Metric
            label="Upcoming deliveries"
            value={metricsError ? "—" : scheduledResult.count ?? 0}
            detail="Scheduled, assigned or out for delivery"
          />
          <Metric
            label="Failed deliveries"
            value={metricsError ? "—" : failedResult.count ?? 0}
            detail="Requires operations review"
          />
        </section>

        {metricsError ? (
          <p role="status" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Some live counts are temporarily unavailable. Open the relevant module to inspect its queue.
          </p>
        ) : null}

        <section className="mt-9">
          <div className="mb-4">
            <h2 className="text-xl font-bold text-[#141923]">Operations modules</h2>
            <p className="mt-1 text-sm text-[#64748B]">
              Existing protected workflows. Access remains limited to the single primary Dairybuy Admin.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <ModuleLink
              href="/admin/orders"
              title="One-time orders"
              description="Review COD orders, filter by date, delivery slot, service area and status, then open individual order details."
            />
            <ModuleLink
              href="/admin/subscription-deliveries"
              title="Subscription deliveries"
              description="Review generated subscription deliveries, inspect customer delivery details and process guarded dispatch outcomes."
            />
            <ModuleLink
              href="/admin/inventory"
              title="Physical inventory"
              description="Record vendor receipts, manage audited stock adjustments and review available, reserved and free stock by service area."
            />
            <ModuleLink
              href="/admin/customers"
              title="Customer management"
              description="Search registered customer accounts, review contact details and inspect recent authentication activity."
            />
            <ModuleLink
              href="/admin/catalogue"
              title="Catalogue management"
              description="Manage product categories, products, variants, pack sizes and image references."
            />
            <ModuleLink
              href="/admin/vendors"
              title="Vendor management"
              description="Manage internal milk suppliers, approval state and vendor-product mappings."
            />
            <ModuleLink
              href="/admin/pricing"
              title="Vendor pricing"
              description="Review current and historical vendor rates, effective dates and customer-facing totals."
            />
          </div>
        </section>

        <section className="mt-8 rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF] p-5">
          <h2 className="text-sm font-bold text-[#075985]">Operational access policy</h2>
          <p className="mt-2 text-sm leading-6 text-[#0C4A6E]">
            This dashboard does not grant new staff permissions or perform financial reconciliation. Inventory, procurement, cash handover, role management and reporting will be added only after their database authorization and audit workflows are complete.
          </p>
        </section>
      </Container>
    </main>
  );
}
