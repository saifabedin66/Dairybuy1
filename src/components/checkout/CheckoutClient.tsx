"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useBag } from "@/components/bag/BagContext";

type CustomerProfile = {
  fullName: string;
  email: string;
  phone: string;
};

type Address = {
  id: string;
  address_type: string;
  recipient_name: string;
  phone: string;
  address_line1: string;
  address_line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  is_default: boolean;
};

type Slot = {
  id: string;
  slotCode: string;
  label: string;
  startTime: string;
  endTime: string;
};

type CheckoutGiftPreview = {
  milkType: "cow" | "buffalo" | "canteen";
  vendorId: string;
  vendorName: string;
  productName: string;
  variantName: string;
  unitPricePaise: 0;
  lineTotalPaise: 0;
  savingsPaise: number;
  status: "eligible" | "selected";
};

type CheckoutPreview = {
  address: {
    recipientName: string;
    phone: string;
    addressLine1: string;
    addressLine2: string | null;
    landmark: string | null;
    city: string;
    state: string;
    pincode: string;
    serviceAreaName: string;
  };
  delivery: {
    date: string;
    label: string;
    startTime: string;
    endTime: string;
    timezone: string;
  };
  cart: {
    items: Array<{
      key: string;
      productName: string;
      variantName: string;
      vendorName: string | null;
      quantity: number;
      unitPricePaise: number;
      deliveryFeePaise: number;
      lineTotalPaise: number;
    }>;
    subtotalPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
  };
  gift?: CheckoutGiftPreview | null;
  deliveryFeePaise: number;
  totalPaise: number;
};

type OrderConfirmation = {
  orderId: string;
  orderNumber: string;
  totalPaise: number;
  paymentMethod: "cod";
  paymentStatus: "pending" | "captured";
  walletAppliedPaise: number;
  status: "pending_confirmation";
  replayed: boolean;
};

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : {};
}

function inr(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function todayKolkata(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function tomorrowKolkata(): string {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function CheckoutClient({ customer, initialWalletBalance = 0 }: { customer: CustomerProfile; initialWalletBalance?: number }) {
  const router = useRouter();
  const { items, clearBag, flushCart } = useBag();
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [addressId, setAddressId] = useState("");
  const [slotId, setSlotId] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(tomorrowKolkata);
  const [deliveryNotes, setDeliveryNotes] = useState("");
  const [preview, setPreview] = useState<CheckoutPreview | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [useWallet, setUseWallet] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch("/api/addresses", { cache: "no-store" }),
      fetch("/api/delivery-slots", { cache: "no-store" }),
    ])
      .then(async ([addressResponse, slotResponse]) => {
        const [addressPayload, slotPayload] = await Promise.all([
          addressResponse.json(),
          slotResponse.json(),
        ]);
        if (!addressResponse.ok || !addressPayload.success) {
          throw new Error(
            addressPayload.error || "Unable to load saved addresses.",
          );
        }
        if (!slotResponse.ok || !slotPayload.success) {
          throw new Error(slotPayload.error || "Unable to load delivery slots.");
        }
        return {
          addresses: (addressPayload.data?.addresses ?? []) as Address[],
          slots: (slotPayload.data?.slots ?? []) as Slot[],
        };
      })
      .then(({ addresses: nextAddresses, slots: nextSlots }) => {
        if (cancelled) return;
        setAddresses(nextAddresses);
        setSlots(nextSlots);
        setAddressId(
          (current) =>
            current ||
            nextAddresses.find((address) => address.is_default)?.id ||
            nextAddresses[0]?.id ||
            "",
        );
        setSlotId((current) => current || nextSlots[0]?.id || "");
        setLoading(false);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setMessage(
          error instanceof Error
            ? error.message
            : "Unable to load checkout details.",
        );
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function validateSelection(): Promise<CheckoutPreview> {
    const response = await fetch("/api/checkout/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ addressId, deliverySlotId: slotId, deliveryDate }),
    });
    const payload = record(await response.json());
    if (!response.ok || payload["success"] !== true) {
      const errors = record(payload["fieldErrors"]);
      setFieldErrors(
        Object.fromEntries(
          Object.entries(errors).filter(
            (entry): entry is [string, string] => typeof entry[1] === "string",
          ),
        ),
      );
      throw new Error(
        typeof payload["error"] === "string"
          ? payload["error"]
          : "Please review your address, delivery slot and cart.",
      );
    }
    setFieldErrors({});
    const data = record(payload["data"]) as unknown as CheckoutPreview;
    setPreview(data);
    return data;
  }

  useEffect(() => {
    if (!addressId || !slotId || !deliveryDate || addresses.length === 0 || slots.length === 0 || items.length === 0) {
      return;
    }

    let active = true;
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/checkout/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body: JSON.stringify({ addressId, deliverySlotId: slotId, deliveryDate }),
        });
        const payload = record(await response.json());
        if (!active) return;
        if (!response.ok || payload["success"] !== true) {
          const errors = record(payload["fieldErrors"]);
          setFieldErrors(
            Object.fromEntries(
              Object.entries(errors).filter(
                (entry): entry is [string, string] => typeof entry[1] === "string",
              ),
            ),
          );
          setPreview(null);
          return;
        }
        setFieldErrors({});
        setPreview(record(payload["data"]) as unknown as CheckoutPreview);
      } catch {
        if (active) setPreview(null);
      }
    }, 200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [addressId, slotId, deliveryDate, addresses.length, slots.length, items]);

  async function reviewOrder() {
    setMessage("");
    try {
      await validateSelection();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Checkout validation failed.",
      );
    }
  }

  async function placeOrder() {
    if (submitting) return;
    setSubmitting(true);
    setMessage("");
    try {
      // Ensure the latest authenticated cart snapshot is saved before the
      // server validates and creates an order from it.
      if (!(await flushCart())) {
        throw new Error("Your bag could not be saved. Please retry before placing the order.");
      }
      await validateSelection();
      const key = idempotencyKey || crypto.randomUUID();
      if (!idempotencyKey) setIdempotencyKey(key);
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          addressId,
          deliverySlotId: slotId,
          deliveryDate,
          idempotencyKey: key,
          deliveryNotes: deliveryNotes.trim() || null,
          useWallet,
        }),
      });
      const payload = record(await response.json());
      if (!response.ok || payload["success"] !== true) {
        const errors = record(payload["fieldErrors"]);
        setFieldErrors(
          Object.fromEntries(
            Object.entries(errors).filter(
              (entry): entry is [string, string] => typeof entry[1] === "string",
            ),
          ),
        );
        throw new Error(
          typeof payload["error"] === "string"
            ? payload["error"]
            : "Your order could not be placed. Please retry.",
        );
      }
      const data = record(payload["data"]) as unknown as OrderConfirmation;
      if (!data.orderId || !data.orderNumber || typeof data.totalPaise !== "number") {
        throw new Error(
          "Order confirmation could not be verified. Your order may have been placed; retry safely.",
        );
      }
      clearBag();
      if (!(await flushCart())) {
        throw new Error(
          "Your order was placed, but your bag could not be cleared on the server. Please refresh your orders page before retrying.",
        );
      }
      router.push(`/orders/${encodeURIComponent(data.orderId)}${data.walletAppliedPaise > 0 ? "?wallet=applied" : ""}`);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Unable to place your order. Please retry.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <p
        className="rounded-2xl border border-[#E2E8F0] bg-white p-6 text-sm text-[#4D596B]"
        role="status"
      >
        Loading your checkout…
      </p>
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
      <section className="space-y-5">
        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-soft sm:p-7">
          <div className="mb-5 rounded-xl border border-[#E2E8F0] bg-[#F8FCFF] p-4">
            <h2 className="text-lg font-bold text-[#141923]">Personal details</h2>
            <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-[#64748B]">Full name</dt><dd className="font-semibold text-[#141923]">{customer.fullName || "Add your name"}</dd></div>
              <div><dt className="text-[#64748B]">Phone number</dt><dd className="font-semibold text-[#141923]">{customer.phone || "Add your phone number"}</dd></div>
              <div className="sm:col-span-2"><dt className="text-[#64748B]">Email address</dt><dd className="break-all font-semibold text-[#141923]">{customer.email || "Not available"}</dd></div>
            </dl>
            <a href="/account" className="mt-3 inline-block text-sm font-semibold text-[#0284C7] underline">Edit personal details</a>
          </div>
          <h2 className="text-xl font-bold text-[#141923]">1. Delivery address</h2>
          {addresses.length === 0 ? (
            <div className="mt-4 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] p-4 text-sm text-[#9D174D]">
              <p>You need a saved delivery address before checkout.</p>
              <a
                className="mt-2 inline-block font-semibold text-[#0284C7] underline"
                href="/account"
              >
                Add an address in your account
              </a>
            </div>
          ) : (
            <div className="mt-4 grid gap-3">
              {addresses.map((address) => (
                <label
                  key={address.id}
                  className={`flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors ${
                    addressId === address.id
                      ? "border-[#0284C7] bg-[#F0F9FF]"
                      : "border-[#E2E8F0] bg-white hover:border-[#0284C7]/50"
                  }`}
                >
                  <input
                    type="radio"
                    name="checkout-address"
                    value={address.id}
                    checked={addressId === address.id}
                    onChange={() => {
                      setAddressId(address.id);
                      setPreview(null);
                      setFieldErrors({});
                      setIdempotencyKey("");
                    }}
                  />
                  <span className="min-w-0 text-sm">
                    <span className="block font-bold text-[#141923]">
                      {address.address_type} · {address.recipient_name}
                      {address.is_default ? " · Default" : ""}
                    </span>
                    <span className="mt-1 block text-[#141923]">
                      {address.address_line1}
                      {address.address_line2 ? `, ${address.address_line2}` : ""}
                      {address.landmark ? `, ${address.landmark}` : ""}
                    </span>
                    <span className="text-[#4D596B]">
                      {address.city}, {address.state} – {address.pincode} ·{" "}
                      {address.phone}
                    </span>
                  </span>
                </label>
              ))}
              <a
                href="/account"
                className="text-sm font-semibold text-[#0284C7] underline"
              >
                Manage delivery addresses
              </a>
            </div>
          )}
          {fieldErrors["addressId"] ? (
            <p className="mt-2 text-sm text-[#9D174D]" role="alert">
              {fieldErrors["addressId"]}
            </p>
          ) : null}
        </div>

        <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-soft sm:p-7">
          <h2 className="text-xl font-bold text-[#141923]">
            2. Delivery date and slot
          </h2>
          <label className="mt-4 grid gap-2 text-sm font-semibold text-[#141923]">
            Delivery date
            <input
              type="date"
              min={todayKolkata()}
              value={deliveryDate}
              onChange={(event) => {
                setDeliveryDate(event.target.value);
                setPreview(null);
                setFieldErrors({});
                setIdempotencyKey("");
              }}
              className="rounded-xl border border-[#CBD5E1] bg-white p-3"
            />
          </label>
          {fieldErrors["deliveryDate"] ? (
            <p className="mt-2 text-sm text-[#9D174D]" role="alert">
              {fieldErrors["deliveryDate"]}
            </p>
          ) : null}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {slots.map((slot) => (
              <label
                key={slot.id}
                className={`cursor-pointer rounded-xl border p-4 transition-colors ${
                  slotId === slot.id
                    ? "border-[#0284C7] bg-[#F0F9FF]"
                    : "border-[#E2E8F0] bg-white hover:border-[#0284C7]/50"
                }`}
              >
                <span className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="delivery-slot"
                    value={slot.id}
                    checked={slotId === slot.id}
                    onChange={() => {
                      setSlotId(slot.id);
                      setPreview(null);
                      setFieldErrors({});
                      setIdempotencyKey("");
                    }}
                  />
                  <span className="font-semibold text-[#141923]">
                    {slot.label}
                  </span>
                </span>
                <span className="mt-1 block pl-6 text-xs text-[#4D596B] tabular-nums">
                  {slot.startTime.slice(0, 5)} – {slot.endTime.slice(0, 5)}
                </span>
              </label>
            ))}
          </div>
          {fieldErrors["deliverySlotId"] ? (
            <p className="mt-2 text-sm text-[#9D174D]" role="alert">
              {fieldErrors["deliverySlotId"]}
            </p>
          ) : null}

          <label className="mt-4 grid gap-2 text-sm font-semibold text-[#141923]">
            Delivery notes{" "}
            <span className="font-normal text-[#4D596B]">(optional)</span>
            <textarea
              maxLength={500}
              rows={3}
              value={deliveryNotes}
              onChange={(event) => setDeliveryNotes(event.target.value)}
              placeholder="Any directions for finding your address?"
              className="rounded-xl border border-[#CBD5E1] bg-white p-3 font-normal"
            />
          </label>
        </div>
      </section>

      <aside className="h-fit rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF]/70 p-5 shadow-soft sm:p-7 lg:sticky lg:top-28">
        <h2 className="text-xl font-bold text-[#141923]">Order summary</h2>
        <p className="mt-1 text-sm text-[#4D596B] tabular-nums">
          {items.length} different product lines in your bag
        </p>

        {preview ? (
          <>
            <div className="mt-5 rounded-xl border border-[#E2E8F0] bg-white p-4 text-sm">
              <p className="font-semibold text-[#141923]">Delivering to</p>
              <p className="mt-1 text-[#141923]">
                {preview.address.recipientName} · {preview.address.phone}
              </p>
              <p className="text-[#4D596B]">
                {preview.address.addressLine1}, {preview.address.city} –{" "}
                {preview.address.pincode}
              </p>
              <p className="mt-3 font-semibold text-[#0284C7]">
                {preview.delivery.date} · {preview.delivery.label}
              </p>
              <p className="text-xs text-[#4D596B]">
                {preview.delivery.timezone}
              </p>
            </div>
            <section className="mt-5 rounded-xl border border-[#E2E8F0] bg-white p-4" aria-label="Product price breakdown">
              <h3 className="text-sm font-bold text-[#141923]">Price details</h3>
              <p className="mt-1 text-xs text-[#64748B]">Each product amount is shown separately.</p>
              <ul className="mt-3 space-y-3">
                {preview.cart.items.map((item) => (
                  <li key={item.key} className="flex items-start justify-between gap-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-[#141923]">{item.productName}</p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {item.variantName}
                        {item.vendorName ? ` · ${item.vendorName}` : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-[#64748B]">
                        {inr(item.unitPricePaise)} × {item.quantity}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[11px] text-[#64748B]">Amount</p>
                      <p className="font-semibold tabular-nums text-[#141923]">{inr(item.lineTotalPaise)}</p>
                    </div>
                  </li>
                ))}
                {preview.gift ? (
                  <li className="flex items-start justify-between gap-3 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] p-3 text-sm">
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[#9D174D]">FIRST ORDER GIFT</p>
                      <p className="font-semibold text-[#141923]">Complimentary first-order gift</p>
                      <p className="mt-0.5 text-xs text-[#9D174D]">{inr(0)} × 1 · You save {inr(preview.gift.savingsPaise)}</p>
                    </div>
                    <p className="shrink-0 font-semibold tabular-nums text-[#9D174D]">FREE</p>
                  </li>
                ) : null}
              </ul>
            </section>
            <dl className="mt-4 space-y-3 text-sm text-[#141923]">
              <div className="flex justify-between gap-4">
                <dt className="text-[#4D596B]">Products subtotal</dt>
                <dd className="font-semibold tabular-nums">
                  {inr(preview.cart.subtotalPaise)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className={preview.deliveryFeePaise === 0 ? "text-[#15803D]" : "text-[#4D596B]"}>Delivery Charges</dt>
                <dd className={preview.deliveryFeePaise === 0 ? "font-bold text-[#15803D] tabular-nums" : "font-semibold tabular-nums"}>
                  {preview.deliveryFeePaise === 0 ? "FREE" : inr(preview.deliveryFeePaise)}
                </dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#15803D]">Platform Fee</dt>
                <dd className="font-bold text-[#15803D]">FREE</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-[#15803D]">Packaging Fee</dt>
                <dd className="font-bold text-[#15803D]">FREE</dd>
              </div>
              {useWallet && initialWalletBalance > 0 ? (
                <div className="flex justify-between gap-4 border-t border-[#BAE6FD] pt-3">
                  <dt className="text-[#4D596B]">Estimated wallet credit</dt>
                  <dd className="font-semibold tabular-nums">− {inr(Math.min(initialWalletBalance, preview.totalPaise))}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-4 border-t border-[#BAE6FD] pt-3 text-base">
                <dt className="font-bold">{useWallet ? "Estimated remaining COD" : "Total amount"}</dt>
                <dd className="font-bold tabular-nums">
                  {inr(Math.max(0, preview.totalPaise - (useWallet ? Math.min(initialWalletBalance, preview.totalPaise) : 0)))}
                </dd>
              </div>
            </dl>
          </>
        ) : (
          <p className="mt-4 rounded-xl border border-[#E2E8F0] bg-white p-4 text-sm text-[#4D596B]">
            Your latest database prices and total are checked automatically when your delivery details are valid.
          </p>
        )}

        {initialWalletBalance > 0 ? (
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl border border-[#BAE6FD] bg-white p-3 text-sm">
            <input type="checkbox" checked={useWallet} onChange={(event) => { setUseWallet(event.target.checked); setIdempotencyKey(""); }} className="mt-1 size-4 accent-[#0284C7]" />
            <span>
              <strong className="block text-[#141923]">Use Dairybuy wallet</strong>
              <span className="mt-1 block text-xs text-[#4D596B]">Available balance: {inr(initialWalletBalance)}. If selected, the wallet will apply up to the order total; any remaining amount stays payable by COD.</span>
            </span>
          </label>
        ) : null}

        {fieldErrors["cart"] ? (
          <p className="mt-3 text-sm text-[#9D174D]" role="alert">
            {fieldErrors["cart"]}
          </p>
        ) : null}
        {message ? (
          <p
            className="mt-3 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] p-3 text-sm text-[#9D174D]"
            role="alert"
          >
            {message}
          </p>
        ) : null}

        <button
          type="button"
          disabled={
            !addressId ||
            !slotId ||
            !deliveryDate ||
            submitting ||
            addresses.length === 0 ||
            slots.length === 0
          }
          onClick={() => void reviewOrder()}
          className="mt-5 min-h-11 w-full rounded-xl border border-[#0284C7] bg-white px-5 py-2.5 text-sm font-semibold text-[#0284C7] transition-colors hover:bg-[#F0F9FF] disabled:opacity-50"
        >
          Review latest total
        </button>

        <button
          type="button"
          disabled={!preview || submitting || addresses.length === 0 || slots.length === 0 || items.length === 0}
          onClick={() => void placeOrder()}
          className="mt-3 min-h-11 w-full rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] disabled:opacity-50"
        >
          {submitting ? "Placing order…" : "Place COD order"}
        </button>

        <p className="mt-3 text-center text-xs leading-relaxed text-[#4D596B]">
          Pay any remaining cash to the delivery agent when your order arrives. Wallet credits are applied only when you select them.
        </p>
      </aside>
    </div>
  );
}
