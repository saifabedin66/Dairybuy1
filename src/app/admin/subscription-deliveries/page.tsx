import Link from "next/link";
import { Container } from "@/components/brand/Container";
import {
  buildAdminSubscriptionDeliveryPageHref,
  getAdminSubscriptionDeliveryPageRange,
  parseAdminSubscriptionDeliveryFilters,
} from "@/lib/services/admin-subscription-deliveries";
import { requireAdmin } from "@/lib/services/admin-authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParams = Record<string, string | string[] | undefined>;

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function kolkataToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value + "T00:00:00+05:30"));
}

export default async function AdminSubscriptionDeliveriesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const filters = parseAdminSubscriptionDeliveryFilters(params);
  const range = getAdminSubscriptionDeliveryPageRange(filters.page);

  const { supabase } = await requireAdmin();

  let deliveryQuery = supabase
    .from("subscription_deliveries")
    .select(
      "id,delivery_date,status,assigned_staff_id,delivery_notes,delivery_slot_id,subscription_id,delivered_at",
      { count: "exact" },
    )
    .order("delivery_date", { ascending: true })
    .order("created_at", { ascending: true })
    .order("id", { ascending: true })
    .range(range.from, range.to);

  if (filters.deliveryDate) {
    deliveryQuery = deliveryQuery.eq("delivery_date", filters.deliveryDate);
  } else {
    deliveryQuery = deliveryQuery.gte("delivery_date", kolkataToday());
  }
  if (filters.status) deliveryQuery = deliveryQuery.eq("status", filters.status);

  const { data: deliveryRows, error: deliveryError, count } = await deliveryQuery;
  if (deliveryError) {
    console.error("[admin/subscription-deliveries] Queue query failed:", deliveryError.message);
    throw new Error("Unable to load subscription deliveries.");
  }

  const deliveries = deliveryRows ?? [];
  const total = count ?? 0;
  const firstResult = total === 0 ? 0 : range.from + 1;
  const lastResult = Math.min(range.from + deliveries.length, total);
  const subscriptionIds = [...new Set(deliveries.map((row) => row.subscription_id))];

  const subscriptionsResult = subscriptionIds.length
    ? await supabase
        .from("subscriptions")
        .select(
          "id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,plan_type,status",
        )
        .in("id", subscriptionIds)
    : { data: [], error: null };

  if (subscriptionsResult.error) {
    throw new Error("Unable to load subscription delivery owners.");
  }

  const subscriptions = subscriptionsResult.data ?? [];
  const addressIds = [...new Set(subscriptions.map((row) => row.customer_address_id))];
  const areaIds = [...new Set(subscriptions.map((row) => row.service_area_id))];
  const slotIds = [...new Set(deliveries.map((row) => row.delivery_slot_id))];

  const [addressesResult, areasResult, slotsResult] = await Promise.all([
    addressIds.length
      ? supabase
          .from("customer_addresses")
          .select("id,recipient_name,phone,address_line1,address_line2,landmark,city,state,pincode")
          .in("id", addressIds)
      : Promise.resolve({ data: [], error: null }),
    areaIds.length
      ? supabase.from("service_areas").select("id,name").in("id", areaIds)
      : Promise.resolve({ data: [], error: null }),
    slotIds.length
      ? supabase.from("delivery_slots").select("id,label,start_time,end_time").in("id", slotIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (addressesResult.error || areasResult.error || slotsResult.error) {
    throw new Error("Unable to load subscription delivery details.");
  }

  const subscriptionById = new Map(subscriptions.map((row) => [row.id, row]));
  const addressById = new Map((addressesResult.data ?? []).map((row) => [row.id, row]));
  const areaById = new Map((areasResult.data ?? []).map((row) => [row.id, row]));
  const slotById = new Map((slotsResult.data ?? []).map((row) => [row.id, row]));

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-6xl">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              Dairybuy operations
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#141923]">
              Subscription deliveries
            </h1>
            <p className="mt-2 text-sm text-[#4D596B]">
              Primary Admin operations · Date {filters.deliveryDate ?? "today onward"}
              {filters.status ? " · Status " + label(filters.status) : " · All statuses"}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/admin/subscription-vendor-settlements" className="text-sm font-semibold text-[#0284C7] underline">
              Vendor settlements
            </Link>
            <Link href="/admin/orders" className="text-sm font-semibold text-[#0284C7] underline">
              One-time orders
            </Link>
            <Link href="/account" className="text-sm font-semibold text-[#0284C7] underline">
              Back to account
            </Link>
          </div>
        </div>

        <form
          method="get"
          className="mb-6 grid gap-3 rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/50 p-4 sm:grid-cols-3"
        >
          <label className="grid gap-1 text-xs font-semibold text-[#141923]">
            Delivery date
            <input
              type="date"
              name="date"
              defaultValue={filters.deliveryDate ?? ""}
              className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal"
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#141923]">
            Delivery status
            <select
              name="status"
              defaultValue={filters.status ?? ""}
              className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal"
            >
              <option value="">All statuses</option>
              {["scheduled", "assigned", "out_for_delivery", "delivered", "skipped", "failed"].map((status) => (
                <option key={status} value={status}>{label(status)}</option>
              ))}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="min-h-11 flex-1 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white hover:bg-[#0369A1]"
            >
              Apply filters
            </button>
            <Link
              href="/admin/subscription-deliveries"
              className="inline-flex min-h-11 items-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#141923]"
            >
              Reset
            </Link>
          </div>
        </form>

        <section aria-label="Delivery results" className="mb-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-[#4D596B]">
            Showing {firstResult}–{lastResult} of {total} deliveries
          </p>
          <nav aria-label="Delivery queue pages" className="flex items-center gap-2">
            {filters.page > 1 ? (
              <Link
                href={buildAdminSubscriptionDeliveryPageHref(filters, filters.page - 1)}
                rel="prev"
                className="inline-flex min-h-10 items-center rounded-lg border border-[#CBD5E1] bg-white px-3 font-semibold text-[#141923]"
              >
                Previous
              </Link>
            ) : null}
            <span className="text-xs text-[#64748B]">Page {filters.page}</span>
            {range.from + deliveries.length < total ? (
              <Link
                href={buildAdminSubscriptionDeliveryPageHref(filters, filters.page + 1)}
                rel="next"
                className="inline-flex min-h-10 items-center rounded-lg border border-[#CBD5E1] bg-white px-3 font-semibold text-[#141923]"
              >
                Next
              </Link>
            ) : null}
          </nav>
        </section>

        {deliveries.length === 0 ? (
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center">
            <h2 className="text-lg font-bold text-[#141923]">No matching subscription deliveries</h2>
            <p className="mt-2 text-sm text-[#4D596B]">
              {filters.deliveryDate
                ? "No generated delivery rows match this date and status."
                : "No current or upcoming generated deliveries were found. The scheduler creates rows only for eligible active subscriptions."}
            </p>
          </section>
        ) : (
          <div className="space-y-3">
            {deliveries.map((delivery) => {
              const subscription = subscriptionById.get(delivery.subscription_id);
              const address = subscription
                ? addressById.get(subscription.customer_address_id)
                : undefined;
              const area = subscription
                ? areaById.get(subscription.service_area_id)
                : undefined;
              const slot = slotById.get(delivery.delivery_slot_id);

              return (
                <article
                  key={delivery.id}
                  className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-soft"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#64748B]">Subscription</p>
                      <h2 className="mt-1 text-lg font-bold text-[#141923]">
                        {subscription?.subscription_number ?? "Subscription record unavailable"}
                      </h2>
                      <p className="mt-1 text-sm text-[#4D596B]">
                        {address?.recipient_name ?? "Customer"} · {address?.phone ?? "Phone unavailable"}
                      </p>
                    </div>
                    <span className="rounded-lg bg-[#F0F9FF] px-3 py-1.5 text-xs font-semibold text-[#0369A1]">
                      {label(delivery.status)}
                    </span>
                  </div>
                  <div className="mt-4 grid gap-3 border-t border-[#E2E8F0] pt-4 text-sm sm:grid-cols-3">
                    <div>
                      <p className="text-xs text-[#64748B]">Delivery date</p>
                      <p className="mt-1 font-semibold text-[#141923]">{formatDate(delivery.delivery_date)}</p>
                    </div>
                    <div>
                      <p className="text-xs text-[#64748B]">Delivery window</p>
                      <p className="mt-1 font-semibold text-[#141923]">
                        {slot ? slot.label + " · " + slot.start_time.slice(0, 5) + "–" + slot.end_time.slice(0, 5) : "Unavailable"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#64748B]">Service area</p>
                      <p className="mt-1 font-semibold text-[#141923]">{area?.name ?? "Unavailable"}</p>
                    </div>
                  </div>
                  <p className="mt-3 text-sm text-[#4D596B]">
                    {address
                      ? [address.address_line1, address.address_line2, address.landmark, address.city, address.pincode].filter(Boolean).join(", ")
                      : "Linked delivery address unavailable"}
                  </p>
                  <div className="mt-4 border-t border-[#E2E8F0] pt-4">
                    <Link
                      href={"/admin/subscription-deliveries/" + encodeURIComponent(delivery.id)}
                      className="text-sm font-semibold text-[#0284C7] underline"
                    >
                      Open delivery details
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </Container>
    </main>
  );
}
