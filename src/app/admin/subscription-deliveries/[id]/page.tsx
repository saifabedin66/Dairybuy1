import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { isValidSubscriptionDeliveryId } from "@/lib/services/admin-subscription-deliveries";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { DeliveryActions } from "./DeliveryActions";
import { recordSubscriptionPackageCollection } from "./package-actions";
import { recordSubscriptionVendorSurchargeAction } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value + "T00:00:00+05:30"));
}

function formatTimestamp(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

type VendorSurchargeCollection = {
  id: string;
  delivery_date: string;
  amount_due_paise: number;
  amount_collected_paise: number | null;
  status: string;
  idempotency_key: string;
  created_at: string;
};

type SurchargeQuery<T> = PromiseLike<{ data: T[] | null; error: { message?: string } | null }> & {
  eq(column: string, value: string): SurchargeQuery<T>;
  order(column: string, options: { ascending: boolean }): SurchargeQuery<T>;
  limit(count: number): SurchargeQuery<T>;
};
type SurchargeQueryClient = {
  from<T>(table: string): { select(columns: string): SurchargeQuery<T> };
};

function formatInr(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export default async function AdminSubscriptionDeliveryDetailPage({
  params,
  searchParams,
}: PageProps<"/admin/subscription-deliveries/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const todayKolkata = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  if (!isValidSubscriptionDeliveryId(id)) notFound();

  const { supabase } = await requireAdmin();

  const { data: delivery, error: deliveryError } = await supabase
    .from("subscription_deliveries")
    .select(
      "id,delivery_date,status,assigned_staff_id,delivery_notes,delivery_slot_id,subscription_id,delivered_at,created_at",
    )
    .eq("id", id)
    .maybeSingle();

  if (deliveryError || !delivery) notFound();

  const { data: subscription, error: subscriptionError } = await supabase
    .from("subscriptions")
    .select(
      "id,subscription_number,status,plan_type,billing_model,start_date,end_date,next_delivery_date,total_paise,customer_id,customer_address_id,service_area_id,delivery_slot_id",
    )
    .eq("id", delivery.subscription_id)
    .maybeSingle();

  if (subscriptionError || !subscription) notFound();

  const surchargeDb = supabase as unknown as SurchargeQueryClient;
  const [itemsResult, addressResult, slotResult, areaResult, packageCollectionResult, surchargeCollectionResult] = await Promise.all([
    supabase
      .from("subscription_items")
      .select("product_variant_id,quantity,quantity_litres,milk_type,vendor_id,price_per_delivery_paise")
      .eq("subscription_id", subscription.id),
    supabase
      .from("customer_addresses")
      .select("recipient_name,phone,address_line1,address_line2,landmark,city,state,pincode")
      .eq("id", subscription.customer_address_id)
      .eq("customer_id", subscription.customer_id)
      .maybeSingle(),
    supabase
      .from("delivery_slots")
      .select("label,start_time,end_time")
      .eq("id", delivery.delivery_slot_id)
      .maybeSingle(),
    supabase
      .from("service_areas")
      .select("name")
      .eq("id", subscription.service_area_id)
      .maybeSingle(),
    subscription.billing_model === "prepaid_package_cod"
      ? supabase.from("subscription_package_cash_collections")
          .select("id,amount_collected_paise,collected_at,receipt_reference")
          .eq("subscription_id", subscription.id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    subscription.billing_model === "prepaid_package_cod"
      ? surchargeDb.from<VendorSurchargeCollection>("subscription_vendor_change_collections")
          .select("id,delivery_date,amount_due_paise,amount_collected_paise,status,idempotency_key,created_at")
          .eq("subscription_id", subscription.id)
          .eq("delivery_date", delivery.delivery_date)
          .order("created_at", { ascending: true })
          .limit(100)
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (itemsResult.error || addressResult.error || slotResult.error || areaResult.error ||
      packageCollectionResult.error || surchargeCollectionResult.error) {
    throw new Error("Unable to load subscription delivery detail records.");
  }

  const items = itemsResult.data ?? [];
  const variantIds = [...new Set(items.map((item) => item.product_variant_id))];
  const vendorIds = [...new Set(items.map((item) => item.vendor_id).filter((value): value is string => Boolean(value)))];

  const [variantsResult, vendorsResult] = await Promise.all([
    variantIds.length
      ? supabase.from("product_variants").select("id,variant_name,brand,pack_size").in("id", variantIds)
      : Promise.resolve({ data: [], error: null }),
    vendorIds.length
      ? supabase.from("vendors").select("id,name").in("id", vendorIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  if (variantsResult.error || vendorsResult.error) {
    throw new Error("Unable to load subscription product information.");
  }

  const variantById = new Map((variantsResult.data ?? []).map((row) => [row.id, row]));
  const vendorById = new Map((vendorsResult.data ?? []).map((row) => [row.id, row]));
  const address = addressResult.data;
  const slot = slotResult.data;
  const area = areaResult.data;

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-4xl">
        <Link
          href="/admin/subscription-deliveries"
          className="text-sm font-semibold text-[#0284C7] underline"
        >
          ← Back to subscription deliveries
        </Link>

        <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              Dairybuy operations
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#141923]">
              {subscription.subscription_number}
            </h1>
            <p className="mt-2 text-sm text-[#4D596B]">
              Delivery {formatDate(delivery.delivery_date)} · Created {formatTimestamp(delivery.created_at)}
            </p>
          </div>
          <span className="rounded-lg bg-[#F0F9FF] px-4 py-2 text-sm font-semibold text-[#0369A1]">
            {label(delivery.status)}
          </span>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Customer and delivery address</h2>
            {address ? (
              <>
                <p className="mt-3 font-semibold text-[#141923]">
                  {address.recipient_name} · {address.phone}
                </p>
                <p className="mt-1 text-sm text-[#141923]">
                  {address.address_line1}
                  {address.address_line2 ? ", " + address.address_line2 : ""}
                  {address.landmark ? ", " + address.landmark : ""}
                </p>
                <p className="text-sm text-[#4D596B]">
                  {address.city}, {address.state} · {address.pincode}
                </p>
              </>
            ) : (
              <p className="mt-3 text-sm text-[#4D596B]">
                The linked saved address is unavailable.
              </p>
            )}
            <p className="mt-3 text-xs text-[#64748B]">
              Customer ID: {subscription.customer_id}
            </p>
            <p className="mt-3 text-xs text-[#64748B]">
              Address is read from the subscription&apos;s linked saved-address record.
            </p>
          </section>

          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Subscription and delivery</h2>
            <dl className="mt-3 space-y-3 text-sm">
              <div>
                <dt className="text-[#64748B]">Subscription status</dt>
                <dd className="font-semibold text-[#141923]">{label(subscription.status)}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Plan</dt>
                <dd className="font-semibold text-[#141923]">{label(subscription.plan_type)}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Delivery window</dt>
                <dd className="font-semibold text-[#141923]">
                  {slot ? slot.label + " · " + slot.start_time.slice(0, 5) + "–" + slot.end_time.slice(0, 5) : "Unavailable"}
                </dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Service area</dt>
                <dd className="font-semibold text-[#141923]">{area?.name ?? "Unavailable"}</dd>
              </div>
              <div>
                <dt className="text-[#64748B]">Assigned staff</dt>
                <dd className="font-semibold text-[#141923]">
                  {delivery.assigned_staff_id ?? "Not yet assigned"}
                </dd>
              </div>
              {delivery.delivered_at ? (
                <div>
                  <dt className="text-[#64748B]">Delivered at</dt>
                  <dd className="font-semibold text-[#141923]">{formatTimestamp(delivery.delivered_at)}</dd>
                </div>
              ) : null}
            </dl>
          </section>
        </div>

        <section className="mt-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-bold text-[#141923]">Scheduled products</h2>
          {items.length ? (
            <ul className="mt-3 divide-y divide-[#E2E8F0]">
              {items.map((item) => {
                const variant = variantById.get(item.product_variant_id);
                const vendor = item.vendor_id ? vendorById.get(item.vendor_id) : undefined;
                return (
                  <li key={item.product_variant_id} className="flex flex-wrap justify-between gap-3 py-3 text-sm">
                    <div>
                      <p className="font-semibold text-[#141923]">
                        {(variant?.brand ? variant.brand + " " : "") + (variant?.variant_name ?? "Dairy product")}
                      </p>
                      <p className="text-xs text-[#64748B]">
                        {variant?.pack_size ?? (item.quantity_litres ? item.quantity_litres + " L" : "Pack")}
                        {item.milk_type ? " · " + label(item.milk_type) + " milk" : ""}
                        {vendor?.name ? " · " + vendor.name : ""}
                        {" · Qty " + item.quantity}
                      </p>
                      <p className="mt-1 text-xs text-[#64748B]">
                        {formatInr(item.price_per_delivery_paise)} per delivery
                      </p>
                    </div>
                    <p className="font-semibold text-[#141923]">
                      {formatInr(item.price_per_delivery_paise * item.quantity)}
                    </p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-sm text-[#4D596B]">No subscription items are available.</p>
          )}
        </section>

        {delivery.delivery_notes ? (
          <section className="mt-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Delivery notes</h2>
            <p className="mt-2 whitespace-pre-wrap text-sm text-[#4D596B]">{delivery.delivery_notes}</p>
          </section>
        ) : null}

        {subscription.billing_model === "prepaid_package_cod" ? (
          <section className="mt-4 rounded-2xl border border-[#BAE6FD] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Full-package COD collection</h2>
            {query["package_collection"] === "success" ? <p role="status" className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Full package cash collection recorded.</p> : null}
            {query["package_collection"] === "failed" ? <p role="alert" className="mt-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">Collection could not be recorded. Refresh and verify the payment and delivery status.</p> : null}
            <p className="mt-2 text-sm text-[#4D596B]">Package total: {formatInr(subscription.total_paise)}. Collect the full package amount once at the first actual delivery. This is separate from daily delivery completion.</p>
            {packageCollectionResult.data ? (
              <p className="mt-3 rounded-xl bg-emerald-50 p-3 text-sm font-semibold text-emerald-800">
                Full package collected: {formatInr(packageCollectionResult.data.amount_collected_paise)} · {formatTimestamp(packageCollectionResult.data.collected_at)}
                {packageCollectionResult.data.receipt_reference ? " · Receipt " + packageCollectionResult.data.receipt_reference : ""}
              </p>
            ) : delivery.status === "out_for_delivery" || delivery.status === "delivered" ? (
              <form action={recordSubscriptionPackageCollection} className="mt-4 grid gap-3">
                <input type="hidden" name="subscription_id" value={subscription.id} />
                <input type="hidden" name="idempotency_key" value={randomUUID()} />
                <input type="hidden" name="return_to" value={"/admin/subscription-deliveries/" + delivery.id} />
                <label className="grid gap-1 text-sm font-semibold text-[#141923]">Receipt reference (optional)
                  <input name="receipt_reference" maxLength={120} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 font-normal" />
                </label>
                <label className="grid gap-1 text-sm font-semibold text-[#141923]">Collection notes (optional)
                  <textarea name="collection_notes" maxLength={500} rows={2} className="rounded-xl border border-[#CBD5E1] p-3 font-normal" />
                </label>
                <p className="text-xs text-[#64748B]">The database derives the amount from the locked package payment. Only the Primary Admin can record this once.</p>
                <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white">Record full package cash collection</button>
              </form>
            ) : <p className="mt-3 text-sm text-[#64748B]">Collection becomes available when the first delivery is out for delivery or delivered.</p>}
          </section>
        ) : null}
        {subscription.billing_model === "prepaid_package_cod" && (surchargeCollectionResult.data ?? []).length ? (
          <section className="mt-4 rounded-2xl border border-[#BAE6FD] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Vendor repricing surcharges</h2>
            <p className="mt-2 text-sm text-[#4D596B]">
              Separate from the prepaid package COD amount. Each repriced subscription item has its own auditable surcharge record.
            </p>
            <div className="mt-3 space-y-4">
              {(surchargeCollectionResult.data ?? []).map((collection) => (
                <div key={collection.id} className="rounded-xl border border-[#E2E8F0] p-4">
                  <p className="text-sm font-semibold text-[#141923]">Amount due: {formatInr(collection.amount_due_paise)}</p>
                  {collection.status === "pending" && delivery.status === "delivered" && delivery.delivery_date === todayKolkata ? (
                    <form action={recordSubscriptionVendorSurchargeAction} className="mt-4 grid gap-3">
                      <input type="hidden" name="collectionId" value={collection.id} />
                      <input type="hidden" name="deliveryId" value={delivery.id} />
                      <input type="hidden" name="idempotencyKey" value={collection.idempotency_key} />
                      <label className="grid gap-1 text-sm font-semibold text-[#141923]">Cash received (₹)
                        <input name="amountRupees" type="number" min="0" step="0.01" max="21474836.47" required className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 font-normal" />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold text-[#141923]">Receipt reference (optional)
                        <input name="receiptReference" maxLength={120} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 font-normal" />
                      </label>
                      <label className="grid gap-1 text-sm font-semibold text-[#141923]">Collection notes (optional)
                        <textarea name="collectionNotes" maxLength={500} rows={2} className="rounded-xl border border-[#CBD5E1] p-3 font-normal" />
                      </label>
                      <p className="text-xs text-[#64748B]">The database verifies the assigned operator, delivery ID and exact amount. A mismatch is recorded as disputed and does not activate the new vendor.</p>
                      <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white">Record surcharge cash</button>
                    </form>
                  ) : (
                    <p className="mt-2 text-sm font-semibold text-[#64748B]">
                      {collection.status === "pending" && delivery.delivery_date < todayKolkata
                        ? "Scheduled collection date has passed. Do not collect late; Primary Admin must cancel or review this request."
                        : collection.status === "pending" && delivery.delivery_date > todayKolkata
                          ? "Collect only on the scheduled delivery date, after delivery is completed."
                          : collection.status === "pending" && delivery.status !== "delivered"
                            ? "Collect after this delivery is completed · " + label(delivery.status)
                            : "Collection status: " + label(collection.status)}
                      {collection.amount_collected_paise !== null ? " · Received " + formatInr(collection.amount_collected_paise) : ""}
                    </p>
                  )}
                </div>
              ))}
            </div>
            {query["surcharge_collection"] === "success" ? <p role="status" className="mt-3 text-sm text-emerald-700">Surcharge collection recorded.</p> : null}
            {query["surcharge_collection"] === "failed" ? <p role="alert" className="mt-3 text-sm text-rose-700">Collection could not be recorded. Refresh and verify the assignment and delivery status.</p> : null}
          </section>
        ) : null}
        <DeliveryActions deliveryId={delivery.id} status={delivery.status} />
      </Container>
    </main>
  );
}
