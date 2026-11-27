import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { isAdminOrOwner } from "@/lib/services/auth-service";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}
function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}
function formatInr(paise: number | null) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format((paise ?? 0) / 100);
}
function eventLabel(value: string) {
  const labels: Record<string, string> = {
    sign_in: "Signed in",
    sign_out: "Signed out",
    auth_callback_completed: "Email verification completed",
    product_view: "Viewed a product",
    cart_add: "Added to cart",
    cart_remove: "Removed from cart",
    vendor_selected: "Selected a milk vendor",
    checkout_started: "Started checkout",
  };
  return labels[value] ?? "Customer activity";
}
function readableStatus(value: string) {
  return value.replaceAll("_", " ");
}

export default async function AdminCustomerDetailPage({
  params,
}: PageProps<"/admin/customers/[id]">) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  if (!isServerSupabaseConfigured()) {
    redirect(`/login?next=${encodeURIComponent(`/admin/customers/${id}`)}`);
  }
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) {
    redirect(`/login?next=${encodeURIComponent(`/admin/customers/${id}`)}`);
  }
  const { data: roles, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);
  if (roleError || !(roles ?? []).some((entry) => isAdminOrOwner(entry.role))) {
    redirect("/account");
  }

  const [profileResult, addressResult, ordersResult, subscriptionsResult, activityResult] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("id,full_name,email,phone,created_at")
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("customer_addresses")
        .select("id,address_type,recipient_name,phone,address_line1,address_line2,landmark,city,state,pincode,is_default,created_at")
        .eq("customer_id", id)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("orders")
        .select("id,order_number,order_type,status,payment_status,payment_method,total_paise,delivery_date,created_at")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("subscriptions")
        .select("id,subscription_number,status,plan_type,start_date,end_date,next_delivery_date,total_paise,duration_days,created_at")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .limit(10),
      supabase
        .from("customer_activity_events")
        .select("id,event_type,entity_type,entity_id,created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(25),
    ]);

  if (profileResult.error) {
    console.error("[admin/customers/detail] Profile query failed:", profileResult.error.message);
    throw new Error("Unable to load customer profile.");
  }
  if (!profileResult.data) notFound();
  if (
    addressResult.error ||
    ordersResult.error ||
    subscriptionsResult.error ||
    activityResult.error
  ) {
    console.error("[admin/customers/detail] Related data query failed:", {
      addresses: addressResult.error?.message,
      orders: ordersResult.error?.message,
      subscriptions: subscriptionsResult.error?.message,
      activity: activityResult.error?.message,
    });
    throw new Error("Unable to load customer account history.");
  }

  const profile = profileResult.data;
  const addresses = addressResult.data ?? [];
  const orders = ordersResult.data ?? [];
  const subscriptions = subscriptionsResult.data ?? [];
  const activities = activityResult.data ?? [];

  return (
    <main className="db-page min-h-[70vh] py-(--section-y)">
      <Container className="max-w-6xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <Link href="/admin/customers" className="text-sm font-semibold text-[#0284C7] underline">
            ← Back to customers
          </Link>
          <Link href="/admin" className="text-sm font-semibold text-[#64748B] underline">
            Admin dashboard
          </Link>
        </div>

        <header className="mb-7 rounded-2xl border border-[#E2E8F0] bg-white p-6">
          <p className="text-xs font-semibold tracking-[0.16em] text-[#0284C7] uppercase">
            Dairybuy · Customer account
          </p>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-[#141923]">
                {profile.full_name || "Name not provided"}
              </h1>
              <p className="mt-2 break-all text-sm text-[#64748B]">
                {profile.email || "Email unavailable"}
              </p>
              <p className="mt-1 text-sm text-[#64748B]">
                {profile.phone || "Phone not provided"} · Joined {formatDate(profile.created_at)}
              </p>
            </div>
            <span className="rounded-full bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#334155]">
              Customer account
            </span>
          </div>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm text-[#64748B]">Recent orders</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{orders.length}</p>
            <p className="mt-1 text-xs text-[#64748B]">Latest 10 orders</p>
          </article>
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm text-[#64748B]">Subscriptions</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{subscriptions.length}</p>
            <p className="mt-1 text-xs text-[#64748B]">Latest 10 plans</p>
          </article>
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm text-[#64748B]">Saved addresses</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{addresses.length}</p>
            <p className="mt-1 text-xs text-[#64748B]">Customer delivery locations</p>
          </article>
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm text-[#64748B]">Activity events</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{activities.length}</p>
            <p className="mt-1 text-xs text-[#64748B]">Latest 25 recorded events</p>
          </article>
        </div>

        <section className="mt-6 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="font-bold text-[#141923]">Order history</h2>
            <p className="mt-1 text-xs text-[#64748B]">Read-only recent order and payment status summary</p>
          </div>
          {orders.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase tracking-wide text-[#64748B]">
                  <tr>
                    <th className="px-5 py-3">Order</th>
                    <th className="px-5 py-3">Placed</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3">Payment</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td className="px-5 py-4 font-semibold text-[#0284C7]">
                        {order.order_type === "one_time" ? (
                          <Link href={`/admin/orders/${order.id}`} className="underline">
                            {order.order_number}
                          </Link>
                        ) : (
                          <span className="text-[#334155]">{order.order_number}</span>
                        )}
                      </td>
                      <td className="px-5 py-4 text-[#64748B]">{formatTimestamp(order.created_at)}</td>
                      <td className="px-5 py-4 capitalize text-[#334155]">{readableStatus(order.status)}</td>
                      <td className="px-5 py-4 text-[#64748B]">
                        {readableStatus(order.payment_method || "unknown")} · {readableStatus(order.payment_status)}
                      </td>
                      <td className="px-5 py-4 text-right font-semibold tabular-nums text-[#141923]">{formatInr(order.total_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="px-5 py-8 text-sm text-[#64748B]">No orders recorded for this customer.</p>}
        </section>

        <section className="mt-5 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="font-bold text-[#141923]">Subscription history</h2>
            <p className="mt-1 text-xs text-[#64748B]">Plan dates, lifecycle status and recorded totals</p>
          </div>
          {subscriptions.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs uppercase tracking-wide text-[#64748B]">
                  <tr>
                    <th className="px-5 py-3">Subscription</th>
                    <th className="px-5 py-3">Plan</th>
                    <th className="px-5 py-3">Period</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {subscriptions.map((subscription) => (
                    <tr key={subscription.id}>
                      <td className="px-5 py-4 font-semibold text-[#141923]">{subscription.subscription_number}</td>
                      <td className="px-5 py-4 capitalize text-[#334155]">{readableStatus(subscription.plan_type)} · {subscription.duration_days} days</td>
                      <td className="px-5 py-4 text-[#64748B]">{formatDate(subscription.start_date)} – {formatDate(subscription.end_date)}</td>
                      <td className="px-5 py-4 capitalize text-[#334155]">{readableStatus(subscription.status)}</td>
                      <td className="px-5 py-4 text-right font-semibold tabular-nums text-[#141923]">{formatInr(subscription.total_paise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="px-5 py-8 text-sm text-[#64748B]">No subscriptions recorded for this customer.</p>}
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="border-b border-[#E2E8F0] px-5 py-4">
              <h2 className="font-bold text-[#141923]">Saved delivery addresses</h2>
            </div>
            {addresses.length ? (
              <ul className="divide-y divide-[#E2E8F0]">
                {addresses.map((address) => (
                  <li key={address.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-[#141923]">{address.recipient_name}</p>
                      {address.is_default ? <span className="rounded-full bg-[#E0F2FE] px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]">Default</span> : null}
                      <span className="text-xs capitalize text-[#64748B]">{address.address_type}</span>
                    </div>
                    <p className="mt-1 text-sm text-[#334155]">
                      {address.address_line1}{address.address_line2 ? `, ${address.address_line2}` : ""}{address.landmark ? `, ${address.landmark}` : ""}
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">{address.city}, {address.state} – {address.pincode} · {address.phone}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-8 text-sm text-[#64748B]">No saved addresses.</p>}
          </section>

          <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="border-b border-[#E2E8F0] px-5 py-4">
              <h2 className="font-bold text-[#141923]">Activity timeline</h2>
              <p className="mt-1 text-xs text-[#64748B]">Only recorded events are shown; this is not a complete session replay.</p>
            </div>
            {activities.length ? (
              <ol className="divide-y divide-[#E2E8F0]">
                {activities.map((activity) => (
                  <li key={activity.id} className="px-5 py-3">
                    <p className="text-sm font-semibold text-[#334155]">{eventLabel(activity.event_type)}</p>
                    <p className="mt-1 text-xs text-[#64748B]">{formatTimestamp(activity.created_at)}</p>
                  </li>
                ))}
              </ol>
            ) : <p className="px-5 py-8 text-sm text-[#64748B]">No activity has been recorded for this customer.</p>}
          </section>
        </div>
      </Container>
    </main>
  );
}
