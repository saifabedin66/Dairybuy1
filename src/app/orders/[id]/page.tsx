import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { CancelOrderButton } from "@/components/orders/CancelOrderButton";
import { OrderLiveStatus } from "@/components/orders/OrderLiveStatus";
import { parseOrderDeliveryAddressSnapshot } from "@/lib/services/order-address-snapshot";
import { ConfirmDeliveryButton } from "@/components/orders/ConfirmDeliveryButton";
import { buttonClasses } from "@/components/ui/button";
import { isDeliveryCancellationAllowed } from "@/lib/services/delivery-time-service";

export const dynamic = "force-dynamic";

function formatInr(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

export default async function OrderConfirmationPage({
  params,
}: PageProps<"/orders/[id]">) {
  const { id } = await params;
  if (!isServerSupabaseConfigured()) {
    redirect(`/login?next=${encodeURIComponent(`/orders/${id}`)}`);
  }
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) {
    redirect(`/login?next=${encodeURIComponent(`/orders/${id}`)}`);
  }

  const { data: order, error } = await supabase
    .from("orders")
    .select(
      "id,order_number,status,payment_status,payment_method,subtotal_paise,delivery_fee_paise,total_paise,wallet_applied_paise,delivery_date,delivery_slot_id,delivery_address_snapshot,delivery_address_snapshot_source,delivery_address_snapshot_at,delivery_notes,created_at",
    )
    .eq("id", id)
    .eq("customer_id", user.id)
    .maybeSingle();
  if (error || !order) notFound();

  const [itemsResult, slotResult, historyResult] = await Promise.all([
    supabase
      .from("order_items")
      .select(
        "id,product_name_snapshot,variant_name_snapshot,brand_snapshot,pack_size_snapshot,vendor_name_snapshot,quantity,quantity_litres,unit_price_paise,total_price_paise",
      )
      .eq("order_id", order.id)
      .order("id"),
    supabase
      .from("delivery_slots")
      .select("label,start_time,end_time,cancellation_deadline_time")
      .eq("id", order.delivery_slot_id)
      .maybeSingle(),
    supabase
      .from("order_status_history")
      .select("from_status,to_status,note,created_at")
      .eq("order_id", order.id)
      .order("created_at", { ascending: true }),
  ]);

  const address = parseOrderDeliveryAddressSnapshot(
    order.delivery_address_snapshot,
  );
  if (
    itemsResult.error ||
    slotResult.error ||
    historyResult.error ||
    !address ||
    !slotResult.data
  ) {
    notFound();
  }

  const canCancel =
    Boolean(order.delivery_date) &&
    isDeliveryCancellationAllowed(order.delivery_date!, slotResult.data.cancellation_deadline_time) &&
    order.payment_method === "cod" &&
    (order.payment_status === "pending" || (order.payment_status === "captured" && order.wallet_applied_paise > 0 && order.total_paise === 0)) &&
    ["pending_confirmation", "confirmed", "processing"].includes(order.status);

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-3xl">
        <section className="rounded-3xl border border-[#BAE6FD] bg-[#F0F9FF]/70 p-6 shadow-soft sm:p-9">
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
            Dairybuy order confirmation
          </p>
          <h1 className="mt-2 text-3xl font-bold text-[#141923]">
            {order.status === "cancelled"
              ? "This order was cancelled"
              : "Thanks, your order is placed!"}
          </h1>
          <p className="mt-2 text-sm text-[#4D596B]">
            {order.status === "cancelled"
              ? "This order will not be delivered."
              : order.status === "delivered"
                ? "Your delivery is complete. Thank you for ordering with Dairybuy."
                : order.status === "out_for_delivery"
                  ? "Your order is out for delivery. You can confirm once it has safely reached you."
                  : "Your order has been received and is awaiting confirmation by the Dairybuy team."}
          </p>
          <OrderLiveStatus scope="customer" orderId={order.id} />

          <div className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-xs text-[#4D596B]">Order number</p>
            <p className="mt-1 text-2xl font-bold text-[#141923]">
              {order.order_number}
            </p>
            <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
              <div>
                <p className="text-[#4D596B]">Order status</p>
                <p className="font-semibold capitalize text-[#141923]">
                  {order.status.replaceAll("_", " ")}
                </p>
              </div>
              <div>
                <p className="text-[#4D596B]">Payment</p>
                <p className="font-semibold text-[#141923]">
                  {order.status === "cancelled" ? "No payment due" : order.total_paise === 0 && order.wallet_applied_paise > 0 ? "Paid from Dairybuy wallet" : `Cash on delivery · ${order.payment_status}`}
                </p>
              </div>
              <div>
                <p className="text-[#4D596B]">Delivery date</p>
                <p className="font-semibold text-[#141923]">
                  {order.delivery_date ?? "To be confirmed"}
                </p>
              </div>
              <div>
                <p className="text-[#4D596B]">Delivery slot</p>
                <p className="font-semibold text-[#141923] tabular-nums">
                  {slotResult.data.label} (
                  {slotResult.data.start_time.slice(0, 5)}–
                  {slotResult.data.end_time.slice(0, 5)})
                </p>
              </div>
            </div>
          </div>

          <div className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="font-bold text-[#141923]">Items ordered</h2>
            <ul className="mt-3 divide-y divide-[#E2E8F0]">
              {(itemsResult.data ?? []).map((item) => {
                const complimentaryGift = item.total_price_paise === 0 && item.unit_price_paise === 0 && item.quantity_litres === 0.25;
                return (
                <li
                  key={item.id}
                  className="flex justify-between gap-4 py-3 text-sm"
                >
                  <div>
                    <p className="font-semibold text-[#141923]">
                      {complimentaryGift ? "Free Milk (Complimentary)" : item.product_name_snapshot ?? "Dairybuy product"}
                    </p>
                    {!complimentaryGift ? (
                      <p className="text-xs text-[#4D596B]">
                        {[
                          item.variant_name_snapshot,
                          item.pack_size_snapshot,
                          item.vendor_name_snapshot,
                        ]
                          .filter(Boolean)
                          .join(" · ")}{" "}
                        · Qty {item.quantity}
                        {item.quantity_litres ? ` · ${item.quantity_litres} L` : ""}
                      </p>
                    ) : null}
                  </div>
                  <p className="shrink-0 font-semibold text-[#141923] tabular-nums">
                    {formatInr(item.total_price_paise)}
                  </p>
                </li>
                );
              })}
            </ul>
            <dl className="mt-3 space-y-2 border-t border-[#E2E8F0] pt-4 text-sm text-[#141923]">
              <div className="flex justify-between">
                <dt className="text-[#4D596B]">Subtotal</dt>
                <dd className="tabular-nums">
                  {formatInr(order.subtotal_paise)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#4D596B]">Delivery fee</dt>
                <dd className="tabular-nums">
                  {order.delivery_fee_paise === 0 ? "FREE" : formatInr(order.delivery_fee_paise)}
                </dd>
              </div>
              {order.wallet_applied_paise > 0 && order.status !== "cancelled" ? (
                <div className="flex justify-between">
                  <dt className="text-[#4D596B]">Dairybuy wallet applied</dt>
                  <dd className="font-semibold tabular-nums">− {formatInr(order.wallet_applied_paise)}</dd>
                </div>
              ) : null}
              <div className="flex justify-between text-base font-bold">
                <dt>
                  {order.status === "cancelled"
                    ? "Total"
                    : order.wallet_applied_paise > 0
                      ? "Remaining COD payable"
                      : "Total to pay on delivery"}
                </dt>
                <dd className="tabular-nums">
                  {formatInr(
                    order.status === "cancelled"
                      ? order.total_paise + order.wallet_applied_paise
                      : order.total_paise,
                  )}
                </dd>
              </div>
            </dl>
          </div>

          {order.status === "out_for_delivery" ? (
            <div className="mt-6 rounded-2xl border border-[#BAE6FD] bg-white p-5 text-sm">
              <h2 className="font-bold text-[#141923]">
                Have you received your order?
              </h2>
              <p className="mt-2 text-[#4D596B]">
                Once your order has arrived, confirm it here. The Dairybuy team can also complete delivery from the admin interface.
              </p>
              <div className="mt-4">
                <ConfirmDeliveryButton orderId={order.id} />
              </div>
            </div>
          ) : null}

          {order.status === "delivered" ? (
            <div className="mt-6 rounded-2xl border border-[#A7F3D0] bg-[#ECFDF5] p-5 text-sm">
              <h2 className="font-bold text-[#0F5132]">Order delivered</h2>
              <p className="mt-1 text-[#0F5132]">
                Delivery has been marked complete. COD payment status remains separate.
              </p>
            </div>
          ) : null}

          <div className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-sm">
            <h2 className="font-bold text-[#141923]">Order updates</h2>
            {historyResult.data?.length ? (
              <ol className="mt-3 space-y-3">
                {historyResult.data.map((event, index) => (
                  <li
                    key={`${event.created_at}-${index}`}
                    className="border-l-2 border-[#BAE6FD] pl-3"
                  >
                    <p className="font-semibold capitalize text-[#141923]">
                      {event.to_status.replaceAll("_", " ")}
                    </p>
                    <p className="text-xs text-[#4D596B]">
                      {new Intl.DateTimeFormat("en-IN", {
                        dateStyle: "medium",
                        timeStyle: "short",
                        timeZone: "Asia/Kolkata",
                      }).format(new Date(event.created_at))}
                    </p>
                    {event.note ? (
                      <p className="mt-1 text-xs text-[#4D596B]">{event.note}</p>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-2 text-xs text-[#4D596B]">
                No additional status updates yet.
              </p>
            )}
          </div>

          <div className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-sm">
            <h2 className="font-bold text-[#141923]">Delivery address</h2>
            <p className="mt-2 font-semibold text-[#141923]">
              {address.recipient_name} · {address.phone}
            </p>
            <p className="text-[#141923]">
              {address.address_line1}
              {address.address_line2 ? `, ${address.address_line2}` : ""}
              {address.landmark ? `, ${address.landmark}` : ""}
            </p>
            <p className="text-[#4D596B]">
              {address.city}, {address.state} – {address.pincode}
            </p>
            <p className="mt-2 text-xs text-[#4D596B]">
              {order.delivery_address_snapshot_source === "legacy_reconstructed"
                ? "Address reconstructed from the currently linked saved address during migration; the original checkout-time address was not retained."
                : "Address captured and preserved when this order was placed."}
            </p>
            {order.delivery_notes ? (
              <p className="mt-2 text-[#4D596B]">Note: {order.delivery_notes}</p>
            ) : null}
          </div>

          <p className="mt-5 text-xs leading-relaxed text-[#4D596B]">
            {order.status === "cancelled"
              ? "This order was cancelled. No payment is due."
              : order.payment_status === "captured"
                ? "Payment has been received for this order."
                : "Payment is pending. Please pay the delivery agent in cash when the order is delivered. Do not pay online for this order."}
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            {canCancel ? <CancelOrderButton orderId={order.id} cancellationDeadlineTime={slotResult.data.cancellation_deadline_time} /> : null}
            <Link
              href="/account/orders"
              className={buttonClasses("outline", "no-underline")}
            >
              My orders
            </Link>
            <Link
              href="/products"
              className={buttonClasses("primary", "no-underline")}
            >
              Continue shopping
            </Link>
            <Link
              href="/account"
              className={buttonClasses("outline", "no-underline")}
            >
              My account
            </Link>
          </div>
        </section>
      </Container>
    </main>
  );
}
