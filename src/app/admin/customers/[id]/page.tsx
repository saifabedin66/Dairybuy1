import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { reviewSubscriptionRefundAction } from "@/app/admin/subscription-refunds/actions";
import { updateAdminCustomerProfileAction } from "./actions";
import { manageAdminCustomerAddressAction } from "./address-actions";
import { manageAdminCustomerSubscriptionAction } from "./subscription-actions";
import { CustomerActivityRealtimeStatus } from "../CustomerActivityRealtimeStatus";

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

const ORDER_PAGE_SIZE = 10;
const SUBSCRIPTION_PAGE_SIZE = 10;
const WALLET_TRANSACTION_PAGE_SIZE = 10;
const REFUND_REQUEST_PAGE_SIZE = 10;

function customerOrderPageHref(customerId: string, page: number, subscriptionsPage: number, walletPage: number, refundsPage: number) {
  return "/admin/customers/" + customerId + "?ordersPage=" + page + "&subscriptionsPage=" + subscriptionsPage + "&walletPage=" + walletPage + "&refundsPage=" + refundsPage + "#order-history";
}

function customerSubscriptionPageHref(customerId: string, page: number, ordersPage: number, walletPage: number, refundsPage: number) {
  return "/admin/customers/" + customerId + "?ordersPage=" + ordersPage + "&subscriptionsPage=" + page + "&walletPage=" + walletPage + "&refundsPage=" + refundsPage + "#subscription-history";
}

function customerWalletPageHref(customerId: string, page: number, ordersPage: number, subscriptionsPage: number, refundsPage: number) {
  return "/admin/customers/" + customerId + "?ordersPage=" + ordersPage + "&subscriptionsPage=" + subscriptionsPage + "&walletPage=" + page + "&refundsPage=" + refundsPage + "#wallet-history";
}

function customerRefundPageHref(customerId: string, page: number, ordersPage: number, subscriptionsPage: number, walletPage: number) {
  return "/admin/customers/" + customerId + "?ordersPage=" + ordersPage + "&subscriptionsPage=" + subscriptionsPage + "&walletPage=" + walletPage + "&refundsPage=" + page + "#refund-history";
}

export default async function AdminCustomerDetailPage({
  params,
  searchParams,
}: PageProps<"/admin/customers/[id]"> & { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const query = await searchParams;
  const requestedOrdersPage = Number(typeof query["ordersPage"] === "string" ? query["ordersPage"] : "1");
  const requestedSubscriptionsPage = Number(typeof query["subscriptionsPage"] === "string" ? query["subscriptionsPage"] : "1");
  const requestedWalletPage = Number(typeof query["walletPage"] === "string" ? query["walletPage"] : "1");
  const requestedRefundsPage = Number(typeof query["refundsPage"] === "string" ? query["refundsPage"] : "1");
  const normalizePage = (value: number) => Number.isSafeInteger(value) && value > 0 ? Math.min(value, 10000) : 1;
  const normalizedRequestedOrdersPage = normalizePage(requestedOrdersPage);
  const normalizedRequestedSubscriptionsPage = normalizePage(requestedSubscriptionsPage);
  const normalizedRequestedWalletPage = normalizePage(requestedWalletPage);
  const normalizedRequestedRefundsPage = normalizePage(requestedRefundsPage);
  if (!isUuid(id)) notFound();

  const { supabase } = await requireAdmin();
  const [orderCountResult, subscriptionCountResult, walletTransactionCountResult, refundRequestCountResult] = await Promise.all([
    supabase.from("orders").select("id", { count: "exact", head: true }).eq("customer_id", id),
    supabase.from("subscriptions").select("id", { count: "exact", head: true }).eq("customer_id", id),
    supabase.from("customer_wallet_transactions").select("id", { count: "exact", head: true }).eq("customer_id", id),
    supabase.from("subscription_refund_requests").select("id", { count: "exact", head: true }).eq("customer_id", id),
  ]);
  if (orderCountResult.error) {
    console.error("[admin/customers/detail] Order count query failed:", orderCountResult.error.message);
    throw new Error("Unable to load customer order history.");
  }
  if (subscriptionCountResult.error) {
    console.error("[admin/customers/detail] Subscription count query failed:", subscriptionCountResult.error.message);
    throw new Error("Unable to load customer subscription history.");
  }
  if (walletTransactionCountResult.error) {
    console.error("[admin/customers/detail] Wallet transaction count query failed:", walletTransactionCountResult.error.message);
    throw new Error("Unable to load customer wallet history.");
  }
  if (refundRequestCountResult.error) {
    console.error("[admin/customers/detail] Refund request count query failed:", refundRequestCountResult.error.message);
    throw new Error("Unable to load customer refund history.");
  }
  const totalOrders = orderCountResult.count ?? 0;
  const totalOrderPages = Math.max(1, Math.ceil(totalOrders / ORDER_PAGE_SIZE));
  const totalSubscriptions = subscriptionCountResult.count ?? 0;
  const totalSubscriptionPages = Math.max(1, Math.ceil(totalSubscriptions / SUBSCRIPTION_PAGE_SIZE));
  const totalWalletTransactions = walletTransactionCountResult.count ?? 0;
  const totalWalletPages = Math.max(1, Math.ceil(totalWalletTransactions / WALLET_TRANSACTION_PAGE_SIZE));
  const totalRefundRequests = refundRequestCountResult.count ?? 0;
  const totalRefundPages = Math.max(1, Math.ceil(totalRefundRequests / REFUND_REQUEST_PAGE_SIZE));
  if (normalizedRequestedOrdersPage > totalOrderPages) redirect(customerOrderPageHref(id, totalOrderPages, normalizedRequestedSubscriptionsPage, normalizedRequestedWalletPage, normalizedRequestedRefundsPage));
  if (normalizedRequestedSubscriptionsPage > totalSubscriptionPages) redirect(customerSubscriptionPageHref(id, totalSubscriptionPages, normalizedRequestedOrdersPage, normalizedRequestedWalletPage, normalizedRequestedRefundsPage));
  if (normalizedRequestedWalletPage > totalWalletPages) redirect(customerWalletPageHref(id, totalWalletPages, normalizedRequestedOrdersPage, normalizedRequestedSubscriptionsPage, normalizedRequestedRefundsPage));
  if (normalizedRequestedRefundsPage > totalRefundPages) redirect(customerRefundPageHref(id, totalRefundPages, normalizedRequestedOrdersPage, normalizedRequestedSubscriptionsPage, normalizedRequestedWalletPage));
  const ordersPage = normalizedRequestedOrdersPage;
  const subscriptionsPage = normalizedRequestedSubscriptionsPage;
  const walletPage = normalizedRequestedWalletPage;
  const refundsPage = normalizedRequestedRefundsPage;
  const orderRangeFrom = (ordersPage - 1) * ORDER_PAGE_SIZE;
  const subscriptionRangeFrom = (subscriptionsPage - 1) * SUBSCRIPTION_PAGE_SIZE;
  const walletRangeFrom = (walletPage - 1) * WALLET_TRANSACTION_PAGE_SIZE;
  const refundRangeFrom = (refundsPage - 1) * REFUND_REQUEST_PAGE_SIZE;

  const [profileResult, addressResult, ordersResult, subscriptionsResult, activityResult, walletResult, walletTransactionsResult, refundRequestsResult] =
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
        .order("id", { ascending: true })
        .range(orderRangeFrom, orderRangeFrom + ORDER_PAGE_SIZE - 1),
      supabase
        .from("subscriptions")
        .select("id,subscription_number,status,plan_type,start_date,end_date,next_delivery_date,total_paise,duration_days,created_at")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(subscriptionRangeFrom, subscriptionRangeFrom + SUBSCRIPTION_PAGE_SIZE - 1),
      supabase
        .from("customer_activity_events")
        .select("id,event_type,entity_type,entity_id,created_at")
        .eq("user_id", id)
        .order("created_at", { ascending: false })
        .limit(25),
      supabase
        .from("customer_wallet_accounts")
        .select("balance_paise")
        .eq("customer_id", id)
        .maybeSingle(),
      supabase
        .from("customer_wallet_transactions")
        .select("id,direction,amount_paise,source_type,description,created_at")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(walletRangeFrom, walletRangeFrom + WALLET_TRANSACTION_PAGE_SIZE - 1),
      supabase
        .from("subscription_refund_requests")
        .select("id,subscription_id,payment_id,requested_amount_paise,eligible_amount_paise,status,customer_reason,decision_reason,created_at,reviewed_at")
        .eq("customer_id", id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(refundRangeFrom, refundRangeFrom + REFUND_REQUEST_PAGE_SIZE - 1),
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
    activityResult.error ||
    walletResult.error ||
    walletTransactionsResult.error ||
    refundRequestsResult.error
  ) {
    console.error("[admin/customers/detail] Related data query failed:", {
      addresses: addressResult.error?.message,
      orders: ordersResult.error?.message,
      subscriptions: subscriptionsResult.error?.message,
      activity: activityResult.error?.message,
      wallet: walletResult.error?.message,
      walletTransactions: walletTransactionsResult.error?.message,
      refundRequests: refundRequestsResult.error?.message,
    });
    throw new Error("Unable to load customer account history.");
  }

  const profile = profileResult.data;
  const addresses = addressResult.data ?? [];
  const orders = ordersResult.data ?? [];
  const subscriptions = subscriptionsResult.data ?? [];
  const activities = activityResult.data ?? [];
  const walletBalancePaise = Number(walletResult.data?.balance_paise ?? 0);
  const walletTransactions = walletTransactionsResult.data ?? [];
  const refundRequests = refundRequestsResult.data ?? [];
  const refundPaymentIds = [...new Set(refundRequests.map((request) => request.payment_id))];
  const refundSubscriptionIds = [...new Set(refundRequests.map((request) => request.subscription_id))];
  const [refundPaymentsResult, packageCollectionsResult] = await Promise.all([
    refundPaymentIds.length
      ? supabase.from("payments").select("id,amount_paise,status,gateway,method").in("id", refundPaymentIds)
      : Promise.resolve({ data: [], error: null }),
    refundSubscriptionIds.length
      ? supabase.from("subscription_package_cash_collections").select("subscription_id,payment_id,amount_collected_paise").in("subscription_id", refundSubscriptionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (refundPaymentsResult.error || packageCollectionsResult.error) {
    console.error("[admin/customers/detail] Refund evidence query failed:", {
      payments: refundPaymentsResult.error?.message,
      collections: packageCollectionsResult.error?.message,
    });
    throw new Error("Unable to load customer refund approval evidence.");
  }
  const refundPaymentById = new Map((refundPaymentsResult.data ?? []).map((payment) => [payment.id, payment]));
  const packageCollectionBySubscriptionId = new Map((packageCollectionsResult.data ?? []).map((collection) => [collection.subscription_id, collection]));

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

        <header id="customer-profile" className="mb-7 rounded-2xl border border-[#E2E8F0] bg-white p-6">
          <p className="text-xs font-semibold tracking-[0.16em] text-[#0284C7] uppercase">Dairybuy · Customer account</p>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-[#141923]">{profile.full_name || "Name not provided"}</h1>
              <p className="mt-2 break-all text-sm text-[#64748B]">{profile.email || "Email unavailable"}</p>
              <p className="mt-1 text-sm text-[#64748B]">{profile.phone || "Phone not provided"} · Joined {formatDate(profile.created_at)}</p>
            </div>
            <span className="rounded-full bg-[#F1F5F9] px-3 py-1.5 text-xs font-semibold text-[#334155]">Customer account</span>
          </div>
          {query["profileResult"] === "success" ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Customer profile updated.</p> : null}
          {query["profileResult"] && query["profileResult"] !== "success" ? <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">Profile update failed. Check the fields and try again.</p> : null}
          <form action={updateAdminCustomerProfileAction} className="mt-5 grid gap-3 border-t border-[#E2E8F0] pt-5 sm:grid-cols-2">
            <input type="hidden" name="customer_id" value={id} />
            <label className="grid gap-1 text-sm font-semibold text-[#334155]">Customer name
              <input name="full_name" required maxLength={120} defaultValue={profile.full_name ?? ""} className="min-h-11 rounded-lg border border-[#CBD5E1] px-3 font-normal" />
            </label>
            <label className="grid gap-1 text-sm font-semibold text-[#334155]">Contact phone
              <input name="phone" maxLength={20} defaultValue={profile.phone ?? ""} inputMode="tel" className="min-h-11 rounded-lg border border-[#CBD5E1] px-3 font-normal" />
            </label>
            <p className="text-xs text-[#64748B] sm:col-span-2">Email and login identity are not editable here. Every successful change is recorded in the Admin audit log.</p>
            <div className="sm:col-span-2"><button type="submit" className="min-h-11 rounded-lg bg-[#0284C7] px-4 text-sm font-semibold text-white">Save customer profile</button></div>
          </form>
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

        <section id="order-history" className="mt-6 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="font-bold text-[#141923]">Order history</h2>
            <p className="mt-1 text-xs text-[#64748B]">Read-only order and payment status history · {totalOrders} total</p>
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
                    <th className="px-5 py-3 text-right">Total</th>\n                    <th className="px-5 py-3">Admin actions</th>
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
          {totalOrderPages > 1 ? (
            <nav aria-label="Customer order history pagination" className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-4">
              {ordersPage > 1 ? (
                <Link href={customerOrderPageHref(id, ordersPage - 1, subscriptionsPage, walletPage, refundsPage)} rel="prev" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Previous orders</Link>
              ) : <span />}
              <span className="text-xs tabular-nums text-[#64748B]">Page {ordersPage} of {totalOrderPages}</span>
              {ordersPage < totalOrderPages ? (
                <Link href={customerOrderPageHref(id, ordersPage + 1, subscriptionsPage, walletPage, refundsPage)} rel="next" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Next orders</Link>
              ) : <span />}
            </nav>
          ) : null}
        </section>

        <section id="subscription-history" className="mt-5 overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
          <div className="border-b border-[#E2E8F0] px-5 py-4">
            <h2 className="font-bold text-[#141923]">Subscription history</h2>
            <p className="mt-1 text-xs text-[#64748B]">Plan dates, lifecycle status and recorded totals · {totalSubscriptions} total</p>
            {query["subscriptionResult"] === "success" ? <p role="status" className="border-b border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">Subscription status updated. No refund was issued by this lifecycle action.</p> : null}
            {query["subscriptionResult"] && query["subscriptionResult"] !== "success" ? <p role="alert" className="border-b border-rose-100 bg-rose-50 p-3 text-sm text-rose-800">{query["subscriptionResult"] === "policy" ? "The subscription policy or delivery cutoff prevents this change." : query["subscriptionResult"] === "stale" ? "The subscription status changed. Refresh and try again." : "Subscription action could not be completed. Refresh and verify the current status."}</p> : null}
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
                      <td className="px-5 py-4">
                        <div className="flex min-w-40 flex-wrap gap-2">
                          {subscription.status === "active" ? (
                            <form action={manageAdminCustomerSubscriptionAction}>
                              <input type="hidden" name="customer_id" value={id} />
                              <input type="hidden" name="subscription_id" value={subscription.id} />
                              <input type="hidden" name="operation" value="pause" />
                              <button type="submit" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#334155]">Pause</button>
                            </form>
                          ) : null}
                          {subscription.status === "paused" ? (
                            <form action={manageAdminCustomerSubscriptionAction}>
                              <input type="hidden" name="customer_id" value={id} />
                              <input type="hidden" name="subscription_id" value={subscription.id} />
                              <input type="hidden" name="operation" value="resume" />
                              <button type="submit" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-xs font-semibold text-[#334155]">Resume</button>
                            </form>
                          ) : null}
                          {["active", "paused"].includes(subscription.status) ? (
                            <details className="basis-full">
                              <summary className="cursor-pointer text-xs font-semibold text-rose-700">Cancel subscription</summary>
                              <form action={manageAdminCustomerSubscriptionAction} className="mt-2 grid gap-2">
                                <input type="hidden" name="customer_id" value={id} />
                                <input type="hidden" name="subscription_id" value={subscription.id} />
                                <input type="hidden" name="operation" value="cancel" />
                                <textarea name="reason" required maxLength={300} rows={2} placeholder="Reason for cancellation (required)" className="w-52 rounded-lg border border-[#CBD5E1] p-2 text-xs" />
                                <button type="submit" className="w-fit rounded-lg bg-rose-700 px-3 py-2 text-xs font-semibold text-white">Confirm cancellation</button>
                              </form>
                            </details>
                          ) : <span className="text-xs text-[#94A3B8]">No lifecycle action</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="px-5 py-8 text-sm text-[#64748B]">No subscriptions recorded for this customer.</p>}
          {totalSubscriptionPages > 1 ? (
            <nav aria-label="Customer subscription history pagination" className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-4">
              {subscriptionsPage > 1 ? (
                <Link href={customerSubscriptionPageHref(id, subscriptionsPage - 1, ordersPage, walletPage, refundsPage)} rel="prev" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Previous subscriptions</Link>
              ) : <span />}
              <span className="text-xs tabular-nums text-[#64748B]">Page {subscriptionsPage} of {totalSubscriptionPages}</span>
              {subscriptionsPage < totalSubscriptionPages ? (
                <Link href={customerSubscriptionPageHref(id, subscriptionsPage + 1, ordersPage, walletPage, refundsPage)} rel="next" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Next subscriptions</Link>
              ) : <span />}
            </nav>
          ) : null}
        </section>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section id="wallet-history" className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="border-b border-[#E2E8F0] px-5 py-4">
              <h2 className="font-bold text-[#141923]">Wallet overview</h2>
              <p className="mt-1 text-xs text-[#64748B]">Read-only balance and transaction history · {totalWalletTransactions} total</p>
            </div>
            <div className="border-b border-[#E2E8F0] px-5 py-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">Available Dairybuy credit</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-[#0369A1]">{formatInr(walletBalancePaise)}</p>
              <p className="mt-1 text-xs text-[#64748B]">Non-withdrawable; redeemable only against future Dairybuy orders.</p>
            </div>
            {walletTransactions.length ? (
              <ul className="divide-y divide-[#E2E8F0]">
                {walletTransactions.map((transaction) => (
                  <li key={transaction.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                    <div>
                      <p className="text-sm font-semibold text-[#334155]">{transaction.description}</p>
                      <p className="mt-1 text-xs text-[#64748B]">{readableStatus(transaction.source_type)} · {formatTimestamp(transaction.created_at)}</p>
                    </div>
                    <p className={transaction.direction === "credit" ? "font-bold text-emerald-700" : "font-bold text-[#141923]"}>
                      {transaction.direction === "credit" ? "+" : "−"}{formatInr(transaction.amount_paise)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-6 text-sm text-[#64748B]">No wallet transactions recorded.</p>}
            {totalWalletPages > 1 ? (
              <nav aria-label="Customer wallet history pagination" className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-4">
                {walletPage > 1 ? (
                  <Link href={customerWalletPageHref(id, walletPage - 1, ordersPage, subscriptionsPage, refundsPage)} rel="prev" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Previous transactions</Link>
                ) : <span />}
                <span className="text-xs tabular-nums text-[#64748B]">Page {walletPage} of {totalWalletPages}</span>
                {walletPage < totalWalletPages ? (
                  <Link href={customerWalletPageHref(id, walletPage + 1, ordersPage, subscriptionsPage, refundsPage)} rel="next" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Next transactions</Link>
                ) : <span />}
              </nav>
            ) : null}
          </section>

          <section id="refund-history" className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="border-b border-[#E2E8F0] px-5 py-4">
              <h2 className="font-bold text-[#141923]">Subscription refund requests</h2>
              <p className="mt-1 text-xs text-[#64748B]">Review pending requests here; approvals use the guarded COD refund workflow · {totalRefundRequests} total</p>
            </div>
            {refundRequests.length ? (
              <ul className="divide-y divide-[#E2E8F0]">
                {refundRequests.map((request) => (
                  <li key={request.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold capitalize text-[#334155]">{readableStatus(request.status)}</p>
                      <p className="text-sm font-bold tabular-nums text-[#141923]">{formatInr(request.requested_amount_paise)}</p>
                    </div>
                    <p className="mt-1 text-xs text-[#64748B]">Eligible amount: {formatInr(request.eligible_amount_paise)} · Requested {formatTimestamp(request.created_at)}</p>
                    {request.customer_reason ? <p className="mt-2 text-sm text-[#475569]">Customer: {request.customer_reason}</p> : null}
                    {request.decision_reason ? <p className="mt-1 text-sm text-[#475569]">Admin decision: {request.decision_reason}</p> : null}
                    {request.reviewed_at ? <p className="mt-1 text-xs text-[#64748B]">Reviewed {formatTimestamp(request.reviewed_at)}</p> : null}
                    {request.status === "pending" ? (() => {
                      const payment = refundPaymentById.get(request.payment_id);
                      const collection = packageCollectionBySubscriptionId.get(request.subscription_id);
                      const canApprove = Boolean(
                        payment && collection &&
                        collection.payment_id === payment.id &&
                        collection.amount_collected_paise === payment.amount_paise &&
                        payment.status === "captured" &&
                        payment.gateway === "cod" &&
                        payment.method === "cod"
                      );
                      return (
                        <form action={reviewSubscriptionRefundAction} className="mt-4 grid gap-3 border-t border-[#E2E8F0] pt-4">
                          <input type="hidden" name="refund_request_id" value={request.id} />
                          <input type="hidden" name="return_customer_id" value={id} />
                          <label className="grid gap-1 text-sm font-semibold text-[#141923]">Decision note
                            <textarea name="decision_reason" required maxLength={500} rows={2} className="rounded-xl border border-[#CBD5E1] p-3 font-normal" placeholder="Reason for approving or rejecting this request" />
                          </label>
                          {!canApprove ? <p className="text-xs text-rose-700">Approval is disabled until matching captured COD payment and package cash collection are recorded. Rejection remains available.</p> : null}
                          <div className="flex flex-wrap gap-2">
                            <button name="decision" value="approve" type="submit" disabled={!canApprove} className="min-h-10 rounded-lg bg-[#0284C7] px-3 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40">Approve &amp; credit wallet</button>
                            <button name="decision" value="reject" type="submit" className="min-h-10 rounded-lg border border-rose-200 bg-rose-50 px-3 text-xs font-semibold text-rose-800">Reject request</button>
                          </div>
                        </form>
                      );
                    })() : null}
                  </li>
                ))}
              </ul>
            ) : <p className="px-5 py-6 text-sm text-[#64748B]">No subscription refund requests recorded.</p>}
            {totalRefundPages > 1 ? (
              <nav aria-label="Customer refund history pagination" className="flex items-center justify-between border-t border-[#E2E8F0] px-5 py-4">
                {refundsPage > 1 ? (
                  <Link href={customerRefundPageHref(id, refundsPage - 1, ordersPage, subscriptionsPage, walletPage)} rel="prev" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Previous requests</Link>
                ) : <span />}
                <span className="text-xs tabular-nums text-[#64748B]">Page {refundsPage} of {totalRefundPages}</span>
                {refundsPage < totalRefundPages ? (
                  <Link href={customerRefundPageHref(id, refundsPage + 1, ordersPage, subscriptionsPage, walletPage)} rel="next" className="rounded-lg border border-[#CBD5E1] px-3 py-2 text-sm font-semibold text-[#334155]">Next requests</Link>
                ) : <span />}
              </nav>
            ) : null}
          </section>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section id="customer-addresses" className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="border-b border-[#E2E8F0] px-5 py-4"><h2 className="font-bold text-[#141923]">Saved delivery addresses</h2><p className="mt-1 text-xs text-[#64748B]">Changes apply to future deliveries only. Existing order delivery snapshots remain unchanged.</p></div>
            {query["addressResult"] === "success" ? <p role="status" className="border-b border-emerald-100 bg-emerald-50 p-3 text-sm text-emerald-800">Customer address updated.</p> : null}
            {query["addressResult"] && query["addressResult"] !== "success" ? <p role="alert" className="border-b border-rose-100 bg-rose-50 p-3 text-sm text-rose-800">{query["addressResult"] === "linked" ? "This address is linked to an order or subscription and cannot be deleted." : "Address operation failed. Check serviceability and field values, then try again."}</p> : null}
            <form action={manageAdminCustomerAddressAction} className="grid gap-3 border-b border-[#E2E8F0] p-5 sm:grid-cols-2">
              <input type="hidden" name="customer_id" value={id} /><input type="hidden" name="operation" value="create" />
              <p className="font-semibold text-[#141923] sm:col-span-2">Add new address</p>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">Address label<select name="address_type" defaultValue="home" className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"><option value="home">Home</option><option value="work">Work</option><option value="other">Other</option></select></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">Recipient name<input name="recipient_name" required maxLength={100} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">Phone<input name="phone" required inputMode="tel" className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">Pincode<input name="pincode" required inputMode="numeric" pattern="[0-9]{6}" maxLength={6} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569] sm:col-span-2">Address line 1<input name="address_line1" required maxLength={500} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">Address line 2<input name="address_line2" maxLength={500} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">Landmark<input name="landmark" maxLength={250} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">City<input name="city" defaultValue="Kolkata" required maxLength={100} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <label className="grid gap-1 text-xs font-semibold text-[#475569]">State<input name="state" defaultValue="West Bengal" required maxLength={100} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" /></label>
              <button type="submit" className="min-h-10 rounded-lg bg-[#0284C7] px-4 text-sm font-semibold text-white sm:col-span-2">Add address</button>
            </form>
            {addresses.length ? <ul className="divide-y divide-[#E2E8F0]">{addresses.map((address) => (
              <li key={address.id} className="space-y-3 p-5">
                <div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-[#141923]">{address.recipient_name}</p>{address.is_default ? <span className="rounded-full bg-[#E0F2FE] px-2 py-0.5 text-[11px] font-semibold text-[#0369A1]">Default</span> : null}<span className="text-xs capitalize text-[#64748B]">{address.address_type}</span></div>
                <p className="text-sm text-[#334155]">{address.address_line1}{address.address_line2 ? `, ${address.address_line2}` : ""}{address.landmark ? `, ${address.landmark}` : ""}</p>
                <p className="text-xs text-[#64748B]">{address.city}, {address.state} – {address.pincode} · {address.phone}</p>
                <details><summary className="cursor-pointer text-sm font-semibold text-[#0284C7]">Edit address</summary>
                  <form action={manageAdminCustomerAddressAction} className="mt-3 grid gap-3 sm:grid-cols-2">
                    <input type="hidden" name="customer_id" value={id}/><input type="hidden" name="address_id" value={address.id}/><input type="hidden" name="operation" value="update"/>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">Label<select name="address_type" defaultValue={address.address_type} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"><option value="home">Home</option><option value="work">Work</option><option value="other">Other</option></select></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">Recipient<input name="recipient_name" required maxLength={100} defaultValue={address.recipient_name} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">Phone<input name="phone" required defaultValue={address.phone} inputMode="tel" className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">Pincode<input name="pincode" required pattern="[0-9]{6}" maxLength={6} defaultValue={address.pincode} inputMode="numeric" className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569] sm:col-span-2">Address line 1<input name="address_line1" required maxLength={500} defaultValue={address.address_line1} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">Address line 2<input name="address_line2" maxLength={500} defaultValue={address.address_line2 ?? ""} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">Landmark<input name="landmark" maxLength={250} defaultValue={address.landmark ?? ""} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">City<input name="city" required maxLength={100} defaultValue={address.city} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <label className="grid gap-1 text-xs font-semibold text-[#475569]">State<input name="state" required maxLength={100} defaultValue={address.state} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal"/></label>
                    <button type="submit" className="min-h-10 rounded-lg bg-[#0284C7] px-4 text-sm font-semibold text-white sm:col-span-2">Save address</button>
                  </form>
                </details>
                <div className="flex flex-wrap gap-2">
                  {!address.is_default ? <form action={manageAdminCustomerAddressAction}><input type="hidden" name="customer_id" value={id}/><input type="hidden" name="address_id" value={address.id}/><input type="hidden" name="operation" value="set_default"/><button type="submit" className="min-h-9 rounded-lg border border-[#CBD5E1] px-3 text-xs font-semibold text-[#334155]">Make default</button></form> : null}
                  <form action={manageAdminCustomerAddressAction}><input type="hidden" name="customer_id" value={id}/><input type="hidden" name="address_id" value={address.id}/><input type="hidden" name="operation" value="delete"/><button type="submit" className="min-h-9 rounded-lg border border-rose-200 px-3 text-xs font-semibold text-rose-700">Delete address</button></form>
                </div>
              </li>
            ))}</ul> : <p className="px-5 py-6 text-sm text-[#64748B]">No saved addresses yet.</p>}
          </section>
          <section className="overflow-hidden rounded-2xl border border-[#E2E8F0] bg-white">
            <div className="border-b border-[#E2E8F0] px-5 py-4">
              <h2 className="font-bold text-[#141923]">Activity timeline</h2>
              <p className="mt-1 text-xs text-[#64748B]">Only recorded events are shown; this is not a complete session replay.</p>
              <CustomerActivityRealtimeStatus userId={id} />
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
