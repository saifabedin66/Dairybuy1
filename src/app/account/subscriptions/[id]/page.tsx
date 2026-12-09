import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";
import { customerSubscriptionAction } from "@/app/account/subscriptions/actions";

export const dynamic = "force-dynamic";

function money(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
}

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export default async function SubscriptionDetailsPage({ params, searchParams }: PageProps<"/account/subscriptions/[id]">) {
  const { id } = await params;
  const query = await searchParams;
  const todayKolkata = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const tomorrowKolkata = new Date(Date.parse(todayKolkata + "T00:00:00.000Z") + 86_400_000).toISOString().slice(0, 10);
  const skipIdempotencyKey = randomUUID();
  if (!isServerSupabaseConfigured()) redirect("/login?next=" + encodeURIComponent("/account/subscriptions/" + id));
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login?next=" + encodeURIComponent("/account/subscriptions/" + id));

  const { data: subscription, error } = await supabase.from("subscriptions")
    .select("id,subscription_number,status,plan_type,billing_model,start_date,end_date,next_delivery_date,total_paise,subtotal_paise,discount_paise,duration_days,delivery_slot_id,customer_address_id,created_at")
    .eq("id", id)
    .eq("customer_id", user.id)
    .maybeSingle();
  if (error || !subscription) notFound();

  const [itemsResult, deliveriesResult, slotResult, addressResult, allocationsResult, refundRequestsResult, packagePaymentResult] = await Promise.all([
    supabase.from("subscription_items")
      .select("id,product_variant_id,quantity,quantity_litres,milk_type,vendor_id,price_per_delivery_paise,line_total_paise")
      .eq("subscription_id", subscription.id),
    supabase.from("subscription_deliveries")
      .select("id,delivery_date,status,delivered_at,delivery_notes,delivery_slot_id")
      .eq("subscription_id", subscription.id)
      .order("delivery_date", { ascending: false })
      .limit(30),
    supabase.from("delivery_slots")
      .select("label,start_time,end_time,cancellation_deadline_time")
      .eq("id", subscription.delivery_slot_id)
      .maybeSingle(),
    supabase.from("customer_addresses")
      .select("recipient_name,address_type,address_line1,address_line2,city,state,pincode")
      .eq("id", subscription.customer_address_id)
      .eq("customer_id", user.id)
      .maybeSingle(),
    subscription.billing_model === "prepaid_package_cod"
      ? supabase.from("subscription_day_allocations")
          .select("id,delivery_date,allocated_amount_paise,refunded_amount_paise,status")
          .eq("subscription_id", subscription.id)
          .order("delivery_date", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    subscription.billing_model === "prepaid_package_cod"
      ? supabase.from("subscription_refund_requests")
          .select("id,requested_amount_paise,status,customer_reason,created_at")
          .eq("subscription_id", subscription.id)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    subscription.billing_model === "prepaid_package_cod"
      ? supabase.from("payments")
          .select("amount_paise,status")
          .eq("subscription_id", subscription.id)
          .is("order_id", null)
          .eq("gateway", "cod")
          .eq("method", "cod")
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (itemsResult.error || deliveriesResult.error || slotResult.error || addressResult.error ||
      allocationsResult.error || refundRequestsResult.error || packagePaymentResult.error) {
    throw new Error("Unable to load subscription detail records.");
  }
  const variantIds = [...new Set((itemsResult.data ?? []).map((item) => item.product_variant_id))];
  const vendorIds = [...new Set((itemsResult.data ?? []).map((item) => item.vendor_id).filter((value): value is string => Boolean(value)))];
  const variantsResult = variantIds.length
    ? await supabase.from("product_variants").select("id,product_id,variant_name,brand,pack_size,unit_quantity,is_orderable").in("id", variantIds)
    : { data: [], error: null };
  if (variantsResult.error) throw new Error("Unable to load subscription product information.");
  const productIds = [...new Set((variantsResult.data ?? []).map((variant) => variant.product_id))];
  const [vendorProductsResult, productsResult, productVariantsResult] = await Promise.all([
    productIds.length
      ? supabase.from("vendor_products").select("vendor_id,product_id,milk_type").in("product_id", productIds).eq("is_active", true)
      : Promise.resolve({ data: [], error: null }),
    productIds.length
      ? supabase.from("products").select("id,product_type").in("id", productIds)
      : Promise.resolve({ data: [], error: null }),
    productIds.length
      ? supabase.from("product_variants").select("id,product_id,variant_name,brand,pack_size,unit_quantity,is_orderable").in("product_id", productIds).eq("is_orderable", true)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (vendorProductsResult.error || productsResult.error || productVariantsResult.error) {
    throw new Error("Unable to load replacement vendor options.");
  }
  const allProductVariants = productVariantsResult.data ?? [];
  const variantById = new Map(allProductVariants.map((variant) => [variant.id, variant]));
  const productById = new Map((productsResult.data ?? []).map((product) => [product.id, product]));
  const pricingVariantIds = [...new Set(allProductVariants
    .filter((variant) => variant.unit_quantity === 0.5 || variant.unit_quantity === 1)
    .map((variant) => variant.id))];
  const candidateVendorIds = (vendorProductsResult.data ?? []).map((row) => row.vendor_id);
  const allVendorIds = [...new Set([...vendorIds, ...candidateVendorIds])];
  const [vendorsResult, vendorPricesResult] = await Promise.all([
    allVendorIds.length
      ? supabase.from("vendors").select("id,name,vendor_type,is_approved,ordering_enabled").in("id", allVendorIds)
      : Promise.resolve({ data: [], error: null }),
    allVendorIds.length && pricingVariantIds.length
      ? supabase.from("vendor_prices")
          .select("vendor_id,product_variant_id,milk_type,price_per_delivery_paise,delivery_fee_paise,total_customer_delivery_paise")
          .in("vendor_id", allVendorIds).in("product_variant_id", pricingVariantIds)
          .eq("is_current", true).is("effective_to", null).lte("effective_from", new Date().toISOString())
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (vendorsResult.error || vendorPricesResult.error) {
    throw new Error("Unable to load subscription vendor pricing.");
  }
  const vendorById = new Map((vendorsResult.data ?? []).map((vendor) => [vendor.id, vendor]));
  const vendorOptionsByItem = new Map((itemsResult.data ?? []).map((item) => {
    const variant = variantById.get(item.product_variant_id);
    const product = variant ? productById.get(variant.product_id) : undefined;
    const expectedVendorType = product?.product_type === "canteen_milk" ? "canteen_vendor" : "milk_vendor";
    const options = (vendorProductsResult.data ?? [])
      .filter((row) => row.product_id === variant?.product_id && row.milk_type === item.milk_type && row.vendor_id !== item.vendor_id)
      .map((row) => vendorById.get(row.vendor_id))
      .filter((vendor) => {
        if (!vendor || !vendor.is_approved || !vendor.ordering_enabled || vendor.vendor_type !== expectedVendorType ||
            (expectedVendorType === "canteen_vendor" && vendor.id !== "canteen-milk-centre")) return false;
        const prices = (vendorPricesResult.data ?? []).filter((price) => price.vendor_id === vendor.id && price.milk_type === item.milk_type);
        const halfVariant = allProductVariants.find((candidate) => candidate.product_id === variant?.product_id && candidate.unit_quantity === 0.5);
        const oneVariant = allProductVariants.find((candidate) => candidate.product_id === variant?.product_id && candidate.unit_quantity === 1);
        const halfRows = prices.filter((price) => price.product_variant_id === halfVariant?.id);
        const oneRows = prices.filter((price) => price.product_variant_id === oneVariant?.id);
        if (halfRows.length !== 1 || oneRows.length !== 1) return false;
        const half = halfRows[0];
        const one = oneRows[0];
        if (!half || !one) return false;
        if (half.total_customer_delivery_paise !== half.price_per_delivery_paise + half.delivery_fee_paise ||
            one.total_customer_delivery_paise !== one.price_per_delivery_paise + one.delivery_fee_paise) return false;
        const litres = Number(item.quantity_litres ?? 1);
        const expected = litres === 0.5
          ? half.total_customer_delivery_paise
          : Math.floor(litres) * one.price_per_delivery_paise +
            (litres - Math.floor(litres) === 0.5 ? half.price_per_delivery_paise : 0) +
            one.delivery_fee_paise;
        return expected === item.price_per_delivery_paise;
      });
    return [item.id, options];
  }));
  const vendorChangeDate = subscription.next_delivery_date && subscription.next_delivery_date >= tomorrowKolkata
    ? subscription.next_delivery_date
    : tomorrowKolkata;

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-3xl">
        <Link href="/account/subscriptions" className="text-sm font-semibold text-[#0284C7] underline">← Back to subscriptions</Link>
        <section className="mt-5 rounded-3xl border border-[#BAE6FD] bg-[#F0F9FF]/70 p-6 sm:p-8">
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">Subscription details</p>
          <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
            <h1 className="text-2xl font-bold text-[#141923]">{subscription.subscription_number}</h1>
            <span className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-[#0284C7]">{label(subscription.status)}</span>
            {subscription.status === "pending_payment" ? (
              <p role="status" className="mt-4 w-full rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 py-3 text-sm text-[#9D174D]">
                Payment is pending verification. This subscription is not active and no deliveries will be generated until a trusted payment confirmation is received. Online payment collection is not connected yet.
              </p>
            ) : null}
            {subscription.status === "active" ? (
              <p className="mt-4 w-full rounded-xl border border-[#BAE6FD] bg-white px-4 py-3 text-sm text-[#0369A1]">
                {subscription.billing_model === "prepaid_package_cod"
                  ? "Your subscription is active. Pay the full package amount in cash at your first delivery; later delivery days do not require separate COD payments."
                  : "Your subscription is active. Delivery generation and payment collection follow your existing subscription agreement."}
              </p>
            ) : null}
          </div>
          <div className="mt-5 grid gap-4 text-sm sm:grid-cols-2">
            <div><p className="text-xs text-[#4D596B]">Plan</p><p className="mt-1 font-semibold text-[#141923]">{label(subscription.plan_type)}</p></div>
            <div><p className="text-xs text-[#4D596B]">Start date</p><p className="mt-1 font-semibold text-[#141923]">{subscription.start_date}</p></div>
            <div><p className="text-xs text-[#4D596B]">Next delivery</p><p className="mt-1 font-semibold text-[#141923]">{subscription.next_delivery_date ?? "Not scheduled"}</p></div>
            <div><p className="text-xs text-[#4D596B]">End date</p><p className="mt-1 font-semibold text-[#141923]">{subscription.end_date ?? "Ongoing"}</p></div>
            <div><p className="text-xs text-[#4D596B]">Delivery slot</p><p className="mt-1 font-semibold text-[#141923]">{slotResult.data ? slotResult.data.label + " · " + slotResult.data.start_time.slice(0, 5) + "–" + slotResult.data.end_time.slice(0, 5) : "Not available"}</p></div>
            <div><p className="text-xs text-[#4D596B]">Plan total</p><p className="mt-1 font-semibold text-[#141923]">{money(subscription.total_paise)}</p></div>
          </div>
        </section>

        <section className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-bold text-[#141923]">Delivery address</h2>
          {addressResult.data ? (
            <p className="mt-2 text-sm leading-relaxed text-[#4D596B]">{addressResult.data.recipient_name} ({addressResult.data.address_type}): {addressResult.data.address_line1}{addressResult.data.address_line2 ? ", " + addressResult.data.address_line2 : ""}, {addressResult.data.city}, {addressResult.data.state} {addressResult.data.pincode}</p>
          ) : <p className="mt-2 text-sm text-[#4D596B]">Saved address details are unavailable.</p>}
        </section>

        <section className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-bold text-[#141923]">Subscription products</h2>
          <ul className="mt-3 divide-y divide-[#E2E8F0]">
            {(itemsResult.data ?? []).map((item) => {
              const variant = variantById.get(item.product_variant_id);
              const vendor = item.vendor_id ? vendorById.get(item.vendor_id) : null;
              return <li key={item.product_variant_id} className="py-3 text-sm">
                <p className="font-semibold text-[#141923]">{variant?.brand ? variant.brand + " " : ""}{variant?.variant_name ?? "Dairy product"}</p>
                <p className="mt-1 text-xs text-[#4D596B]">{item.quantity_litres ? item.quantity_litres + " L × " + item.quantity + " per delivery" : (variant?.pack_size ?? "Pack") + " · Qty " + item.quantity}{item.milk_type ? " · " + label(item.milk_type) : ""}{vendor ? " · " + vendor.name : ""}</p>
                <p className="mt-1 text-xs font-semibold text-[#141923]">{money(item.price_per_delivery_paise)} per {item.quantity_litres ?? 1} L unit · {money(Math.round((item.line_total_paise ?? item.price_per_delivery_paise * item.quantity) / (subscription.duration_days ?? (subscription.plan_type === "7_day" ? 7 : 30))))} per delivery</p>
              </li>;
            })}
          </ul>
          <dl className="mt-3 space-y-2 border-t border-[#E2E8F0] pt-4 text-sm">
            <div className="flex justify-between"><dt className="text-[#4D596B]">Subtotal</dt><dd>{money(subscription.subtotal_paise)}</dd></div>
            <div className="flex justify-between"><dt className="text-[#4D596B]">Discount</dt><dd>{money(subscription.discount_paise)}</dd></div>
            <div className="flex justify-between font-bold"><dt>Total</dt><dd>{money(subscription.total_paise)}</dd></div>
          </dl>
        </section>

        {subscription.status === "active" ? (
          <section className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Change milk vendor</h2>
            <p className="mt-2 text-sm text-[#4D596B]">
              Choose an approved replacement vendor for a future delivery. The change is confirmed only when the replacement has the same per-delivery price as your current subscription.
            </p>
            <div className="mt-3 divide-y divide-[#E2E8F0]">
              {(itemsResult.data ?? []).filter((item) => item.milk_type && item.vendor_id).map((item) => {
                const variant = variantById.get(item.product_variant_id);
                const currentVendor = vendorById.get(item.vendor_id!);
                const options = vendorOptionsByItem.get(item.id) ?? [];
                return (
                  <div key={item.id} className="py-4">
                    <p className="font-semibold text-[#141923]">
                      {variant?.brand ? variant.brand + " " : ""}{variant?.variant_name ?? "Milk product"}
                    </p>
                    <p className="mt-1 text-xs text-[#64748B]">
                      Current vendor: {currentVendor?.name ?? "Unavailable"} · {label(item.milk_type!)}
                    </p>
                    {options.length ? (
                      <form action={customerSubscriptionAction} className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                        <input type="hidden" name="subscription_id" value={subscription.id} />
                        <input type="hidden" name="subscription_action" value="change_vendor" />
                        <input type="hidden" name="subscription_item_id" value={item.id} />
                        <input type="hidden" name="idempotency_key" value={randomUUID()} />
                        <label className="grid gap-1 text-xs font-semibold text-[#141923]">
                          Replacement vendor
                          <select name="new_vendor_id" required defaultValue="" className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal">
                            <option value="" disabled>Select vendor</option>
                            {options.map((vendor) => <option key={vendor!.id} value={vendor!.id}>{vendor!.name}</option>)}
                          </select>
                        </label>
                        <label className="grid gap-1 text-xs font-semibold text-[#141923]">
                          Effective from
                          <input type="date" name="effective_from" min={tomorrowKolkata} max={subscription.end_date ?? undefined} defaultValue={vendorChangeDate} required className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
                        </label>
                        <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white hover:bg-[#0369A1]">
                          Request change
                        </button>
                      </form>
                    ) : (
                      <p className="mt-2 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-sm text-[#92400E]">
                        No approved alternative currently matches your existing {money(item.price_per_delivery_paise)} per-delivery price. Your subscription price will not change automatically. Contact Dairybuy support if you want a repricing option.
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ) : null}

        <section className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-bold text-[#141923]">Delivery history</h2>
          {(deliveriesResult.data ?? []).length ? (
            <ul className="mt-3 divide-y divide-[#E2E8F0]">
              {(deliveriesResult.data ?? []).map((delivery) => (
                <li key={delivery.id} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                  <span className="text-[#141923]">{delivery.delivery_date}</span>
                  <span className="font-semibold capitalize text-[#0284C7]">{label(delivery.status)}</span>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-[#4D596B]">No delivery history has been recorded.</p>}
        </section>
        {subscription.billing_model === "prepaid_package_cod" ? (() => {
          const refundableAllocations = (allocationsResult.data ?? []).filter((day) => (day.status === "cancelled" || day.status === "partially_refunded"));
          const cancelledUnusedPaise = refundableAllocations.reduce((sum, day) =>
            sum + Math.max(0, day.allocated_amount_paise - day.refunded_amount_paise), 0);
          const pendingReservedPaise = (refundRequestsResult.data ?? [])
            .filter((request) => request.status === "pending")
            .reduce((sum, request) => sum + request.requested_amount_paise, 0);
          const unusedPaise = Math.max(0, cancelledUnusedPaise - pendingReservedPaise);
          return (
            <section className="mt-5 rounded-2xl border border-[#BAE6FD] bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold text-[#141923]">Prepaid package & refund requests</h2>
                  <p className="mt-1 text-sm text-[#4D596B]">Your package is paid once at the first delivery. Each day keeps its original paise-level allocation.</p>
                </div>
                <a href="/account/wallet" className="text-sm font-semibold text-[#0284C7] underline">View Dairybuy wallet</a>
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                <div className="rounded-xl bg-[#F0F9FF] p-3">
                  <p className="text-xs text-[#64748B]">Package amount</p>
                  <p className="mt-1 font-bold text-[#141923]">{money(subscription.total_paise)}</p>
                </div>
                <div className="rounded-xl bg-[#F0F9FF] p-3">
                  <p className="text-xs text-[#64748B]">Cancelled-day allocation not yet refunded</p>
                  <p className="mt-1 font-bold text-[#141923]">{money(unusedPaise)}</p>
                </div>
                <div className="rounded-xl bg-[#F0F9FF] p-3 sm:col-span-2">
                  <p className="text-xs text-[#64748B]">Full-package COD collection</p>
                  <p className="mt-1 font-bold text-[#141923]">
                    {packagePaymentResult.data?.status === "captured"
                      ? "Collected and verified · " + money(packagePaymentResult.data.amount_paise)
                      : packagePaymentResult.data?.status === "pending"
                        ? "Due in cash at first delivery · " + money(packagePaymentResult.data.amount_paise)
                        : "Collection status unavailable"}
                  </p>
                  <p className="mt-1 text-xs text-[#64748B]">The package is marked collected only after the Primary Admin records the received cash.</p>
                </div>
              </div>
              <ul className="mt-4 divide-y divide-[#E2E8F0]">
                {(allocationsResult.data ?? []).map((day) => (
                  <li key={day.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                    <span>{day.delivery_date} · {label(day.status)}</span>
                    <span className="font-semibold">{money(day.allocated_amount_paise)} · refunded {money(day.refunded_amount_paise)}</span>
                  </li>
                ))}
              </ul>
              {(refundRequestsResult.data ?? []).length ? (
                <div className="mt-4 border-t border-[#E2E8F0] pt-4">
                  <h3 className="text-sm font-bold text-[#141923]">Your refund requests</h3>
                  <ul className="mt-2 divide-y divide-[#E2E8F0]">
                    {(refundRequestsResult.data ?? []).map((request) => (
                      <li key={request.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                        <span>{new Date(request.created_at).toLocaleDateString("en-IN")} · {label(request.status)}</span>
                        <span className="font-semibold">{money(request.requested_amount_paise)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {unusedPaise > 0 && subscription.status !== "pending_payment" ? (
                <form action={customerSubscriptionAction} className="mt-4 grid gap-3 border-t border-[#E2E8F0] pt-4">
                  <input type="hidden" name="subscription_id" value={subscription.id} />
                  <input type="hidden" name="subscription_action" value="request_refund" />
                  <input type="hidden" name="idempotency_key" value={randomUUID()} />
                  <label className="grid gap-1 text-sm font-semibold text-[#141923]">
                    Refund amount (₹)
                    <input name="refund_amount" type="number" min="0.01" max={(unusedPaise / 100).toFixed(2)} step="0.01" required className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 font-normal" />
                  </label>
                  <label className="grid gap-1 text-sm font-semibold text-[#141923]">
                    Reason (optional)
                    <textarea name="refund_reason" maxLength={300} rows={2} className="rounded-xl border border-[#CBD5E1] p-3 font-normal" />
                  </label>
                  <p className="text-xs text-[#64748B]">Only cancelled, undelivered days qualify. Pending requests reserve their amount. Primary Admin approval is required before wallet credit.</p>
                  <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white">Submit refund request</button>
                </form>
              ) : null}
            </section>
          );
        })() : null}

        <section className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-bold text-[#141923]">Manage subscription</h2>
          {slotResult.data?.cancellation_deadline_time ? (
            <p className="mt-3 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-sm text-[#0369A1]">
              For a delivery scheduled today, cancel before {slotResult.data.cancellation_deadline_time.slice(0, 5) === "07:00" ? "7 AM" : slotResult.data.cancellation_deadline_time.slice(0, 5) === "16:00" ? "4 PM" : slotResult.data.cancellation_deadline_time.slice(0, 5)} IST. After the deadline, today&apos;s delivery cannot be cancelled.
            </p>
          ) : null}
          {query["action"] === "success" ? (
            <p role="status" className="mt-3 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-sm font-medium text-[#0369A1]">Your subscription has been updated.</p>
          ) : query["action"] === "failed" ? (
            <p role="alert" className="mt-3 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-3 py-2 text-sm font-medium text-[#9D174D]">This action could not be completed. Check the delivery cut-off and subscription status, then try again.</p>
          ) : null}
          <div className="mt-4 flex flex-wrap gap-2">
            {subscription.status === "active" ? (
              <form action={customerSubscriptionAction}>
                <input type="hidden" name="subscription_id" value={subscription.id} />
                <input type="hidden" name="subscription_action" value="pause" />
                <button type="submit" className="min-h-11 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-4 text-sm font-semibold text-[#0369A1] hover:bg-[#E0F2FE]">Pause subscription</button>
              </form>
            ) : null}
            {subscription.status === "paused" ? (
              <form action={customerSubscriptionAction}>
                <input type="hidden" name="subscription_id" value={subscription.id} />
                <input type="hidden" name="subscription_action" value="resume" />
                <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white hover:bg-[#0369A1]">Resume subscription</button>
              </form>
            ) : null}
            {subscription.status === "active" || subscription.status === "paused" ? (
              <form action={customerSubscriptionAction}>
                <input type="hidden" name="subscription_id" value={subscription.id} />
                <input type="hidden" name="subscription_action" value="cancel" />
                <button type="submit" className="min-h-11 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] px-4 text-sm font-semibold text-[#9D174D] hover:bg-[#FCE7F3]">Cancel subscription</button>
              </form>
            ) : null}
          </div>
          {subscription.status === "active" ? (
            <form action={customerSubscriptionAction} className="mt-5 grid gap-3 border-t border-[#E2E8F0] pt-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <input type="hidden" name="subscription_id" value={subscription.id} />
              <input type="hidden" name="subscription_action" value="skip" />
              <input type="hidden" name="idempotency_key" value={skipIdempotencyKey} />
              <label className="grid gap-1.5 text-sm font-medium text-[#4D596B]">
                Skip a delivery
                <input type="date" name="skip_date" min={todayKolkata} required className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-[#141923] focus:border-[#0284C7] focus:outline-none" />
              </label>
              <button type="submit" className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-4 text-sm font-semibold text-[#141923] hover:border-[#0284C7]">Skip selected date</button>
            </form>
          ) : null}
          <p className="mt-4 text-xs leading-relaxed text-[#64748B]">
            Changes are checked by Dairybuy&apos;s subscription rules and delivery cut-offs. Assigned or dispatched deliveries cannot be changed. Vendor changes apply only to future, unassigned deliveries and require an identical per-delivery price.
          </p>
        </section>
      </Container>
    </main>
  );
}
