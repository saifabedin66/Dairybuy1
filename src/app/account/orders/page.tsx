import Link from "next/link";
import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { CancelOrderButton } from "@/components/orders/CancelOrderButton";
import { OrderLiveStatus } from "@/components/orders/OrderLiveStatus";
import { buttonClasses } from "@/components/ui/button";
import { isDeliveryCancellationAllowed } from "@/lib/services/delivery-time-service";

export const dynamic = "force-dynamic";

type OrderRow = {
  id: string;
  order_number: string;
  status: string;
  payment_status: string;
  payment_method: string | null;
  total_paise: number;
  wallet_applied_paise: number;
  delivery_date: string | null;
  delivery_slot_id: string;
  created_at: string;
};

type SlotRow = {
  id: string;
  label: string;
  start_time: string;
  end_time: string;
  cancellation_deadline_time: string;
};

function formatInr(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function canCancel(order: OrderRow, slot: SlotRow | undefined) {
  return Boolean(
    slot &&
      order.delivery_date &&
      isDeliveryCancellationAllowed(order.delivery_date, slot.cancellation_deadline_time) &&
      order.payment_method === "cod" &&
      (order.payment_status === "pending" ||
        (order.payment_status === "captured" &&
          order.wallet_applied_paise > 0 &&
          order.total_paise === 0)) &&
      ["pending_confirmation", "confirmed", "processing"].includes(
        order.status,
      ),
  );
}

export default async function CustomerOrderHistoryPage() {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/account/orders");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login?next=/account/orders");

  const { data: orderData, error } = await supabase
    .from("orders")
    .select(
      "id,order_number,status,payment_status,payment_method,total_paise,wallet_applied_paise,delivery_date,delivery_slot_id,created_at",
    )
    .eq("customer_id", user.id)
    .eq("order_type", "one_time")
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(50);
  if (error) throw new Error("Unable to load your order history.");

  const orders = (orderData ?? []) as OrderRow[];
  const slotIds = [...new Set(orders.map((order) => order.delivery_slot_id))];
  const orderIds = orders.map((order) => order.id);
  const [slotResult, itemsResult] = await Promise.all([
    slotIds.length
      ? supabase
          .from("delivery_slots")
          .select("id,label,start_time,end_time,cancellation_deadline_time")
          .in("id", slotIds)
      : Promise.resolve({ data: [], error: null }),
    orderIds.length
      ? supabase
          .from("order_items")
          .select("order_id,product_name_snapshot,variant_name_snapshot,brand_snapshot,pack_size_snapshot,quantity,quantity_litres,unit_price_paise,total_price_paise")
          .in("order_id", orderIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (slotResult.error || itemsResult.error) throw new Error("Unable to load order details.");

  const slots = new Map(
    ((slotResult.data ?? []) as SlotRow[]).map((slot) => [slot.id, slot]),
  );
  const itemsByOrder = new Map<string, typeof itemsResult.data>();
  for (const item of itemsResult.data ?? []) {
    const current = itemsByOrder.get(item.order_id) ?? [];
    itemsByOrder.set(item.order_id, [...current, item]);
  }

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-4xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              Your Dairybuy account
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#141923]">My orders</h1>
            <p className="mt-2 text-sm text-[#4D596B]">
              Your recent one-time orders and delivery updates.
            </p>
            <OrderLiveStatus scope="customer" />
          </div>
          <Link
            href="/account"
            className="text-sm font-semibold text-[#0284C7] underline"
          >
            Back to account
          </Link>
        </div>

        {orders.length === 0 ? (
          <section className="rounded-3xl border border-[#E2E8F0] bg-[#F0F9FF]/50 p-8 text-center">
            <h2 className="text-xl font-bold text-[#141923]">No orders yet</h2>
            <p className="mt-2 text-sm text-[#4D596B]">
              Your placed orders will appear here.
            </p>
            <Link
              href="/products"
              className={buttonClasses("primary", "mt-5 no-underline")}
            >
              Browse products
            </Link>
          </section>
        ) : (
          <ul className="space-y-4">
            {orders.map((order) => {
              const slot = slots.get(order.delivery_slot_id);
              return (
                <li
                  key={order.id}
                  className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-soft sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#4D596B]">Order number</p>
                      <p className="mt-1 text-lg font-bold text-[#141923]">
                        {order.order_number}
                      </p>
                      <p className="mt-1 text-xs text-[#4D596B]">
                        Placed{" "}
                        {new Intl.DateTimeFormat("en-IN", {
                          dateStyle: "medium",
                          timeStyle: "short",
                          timeZone: "Asia/Kolkata",
                        }).format(new Date(order.created_at))}
                      </p>
                    </div>
                    <span className="rounded-lg bg-[#F0F9FF] px-3 py-1.5 text-xs font-semibold capitalize text-[#0284C7]">
                      {order.status.replaceAll("_", " ")}
                    </span>
                  </div>

                  <div className="mt-4 grid gap-3 border-t border-[#E2E8F0] pt-4 text-sm sm:grid-cols-3">
                    <div className="sm:col-span-3">
                      <p className="text-xs text-[#4D596B]">Items</p>
                      <p className="mt-1 font-medium text-[#141923]">
                        {(itemsByOrder.get(order.id) ?? []).map((item) => {
                          const complimentaryGift = item.total_price_paise === 0 && item.unit_price_paise === 0 && item.quantity_litres === 0.25;
                          if (complimentaryGift) return "Free Milk (Complimentary)";
                          const name = [item.brand_snapshot, item.product_name_snapshot, item.variant_name_snapshot].filter(Boolean).join(" ");
                          const volume = item.quantity_litres ? " · " + item.quantity_litres + " L" : "";
                          return name + " × " + item.quantity + volume;
                        }).join(", ") || "Order items unavailable"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#4D596B]">Delivery date</p>
                      <p className="mt-1 font-semibold text-[#141923]">
                        {order.delivery_date ?? "To be confirmed"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#4D596B]">Delivery slot</p>
                      <p className="mt-1 font-semibold text-[#141923]">
                        {slot
                          ? `${slot.label} · ${slot.start_time.slice(0, 5)}–${slot.end_time.slice(0, 5)}`
                          : "Slot details unavailable"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-[#4D596B]">
                        Total · {(order.payment_method ?? "Payment method pending").replaceAll("_", " ")}
                      </p>
                      <p className="mt-1 font-semibold text-[#141923] tabular-nums">
                        {formatInr(order.total_paise + order.wallet_applied_paise)}
                      </p>
                      {order.wallet_applied_paise > 0 ? (
                        <p className="mt-0.5 text-xs text-[#4D596B]">
                          {order.total_paise === 0
                            ? "Paid from Dairybuy wallet"
                            : `${formatInr(order.wallet_applied_paise)} paid from Dairybuy wallet`}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <Link
                      href={`/orders/${encodeURIComponent(order.id)}`}
                      className="text-sm font-semibold text-[#0284C7] underline"
                    >
                      View order details
                    </Link>
                    {canCancel(order, slot) ? (
                      <CancelOrderButton orderId={order.id} cancellationDeadlineTime={slot?.cancellation_deadline_time} />
                    ) : null}
                  </div>

                  {order.status === "cancelled" ? (
                    <p className="mt-3 text-xs text-[#4D596B]">
                      This order was cancelled. No payment is due.
                    </p>
                  ) : order.payment_status === "pending" ? (
                    <p className="mt-3 text-xs text-[#4D596B]">
                      Payment is pending. Pay cash to the delivery agent only if the order is delivered.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </Container>
    </main>
  );
}
