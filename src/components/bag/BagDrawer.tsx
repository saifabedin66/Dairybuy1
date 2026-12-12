"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { useBag } from "@/components/bag/BagContext";
import { DeliveryInfo } from "@/components/delivery/DeliveryInfo";
import { buttonClasses } from "@/components/ui/button";
import { resolveProductImage } from "@/lib/product-media";
import type { MilkVendor } from "@/lib/milk";

export function BagDrawer() {
  const {
    items,
    totalCount,
    isOpen,
    closeBag,
    incrementItem,
    decrementItem,
    removeItem,
    clearBag,
    flushCart,
  } = useBag();
  const pathname = usePathname();
  const router = useRouter();
  const [giftSelection, setGiftSelection] = useState<{ milkType: "cow" | "buffalo" | "canteen"; vendorId: string; savingsPaise?: number | null } | null>(null);
  const [giftAvailable, setGiftAvailable] = useState(false);
  const [giftSaving, setGiftSaving] = useState(false);
  const [giftMessage, setGiftMessage] = useState("");
  const [cowVendors, setCowVendors] = useState<MilkVendor[]>([]);

  useEffect(() => {
    if (!isOpen || pathname.startsWith("/admin")) return;
    let active = true;
    const refreshOffer = () => {
      void Promise.all([
        fetch("/api/offers/first-order-milk", { cache: "no-store" }).then((response) => response.json()),
        fetch("/api/vendors/milk", { cache: "no-store" }).then((response) => response.json()),
      ]).then(([offerPayload, vendorPayload]) => {
        if (!active) return;
        const selection = offerPayload.data?.selection;
        setGiftAvailable(offerPayload.success === true && offerPayload.data?.active === true);
        setGiftSelection(selection && (selection.milkType === "cow" || selection.milkType === "buffalo" || selection.milkType === "canteen") &&
          typeof selection.vendorId === "string" ? {
            milkType: selection.milkType,
            vendorId: selection.vendorId,
            savingsPaise: typeof offerPayload.data?.savingsPaise === "number" ? offerPayload.data.savingsPaise : null,
          } : null);
        const vendors = vendorPayload.data?.vendors;
        setCowVendors(Array.isArray(vendors) ? (vendors as MilkVendor[]).filter((vendor) =>
          vendor.orderingEnabled && vendor.verifiedOptions.some((option) => option.type === "cow" && Boolean(option.variantId500ml))) : []);
      }).catch(() => {
        if (active) { setGiftAvailable(false); setGiftSelection(null); setCowVendors([]); }
      });
    };
    refreshOffer();
    window.addEventListener("dairybuy:offer-selection-updated", refreshOffer);
    return () => { active = false; window.removeEventListener("dairybuy:offer-selection-updated", refreshOffer); };
  }, [isOpen, pathname]);

  async function addFreeCowMilkGift() {
    if (giftSaving || giftSelection || !giftAvailable || cowVendors.length === 0) return;
    setGiftSaving(true);
    setGiftMessage("");
    try {
      const vendor = cowVendors[0];
      if (!vendor) {
        throw new Error("The complimentary gift is currently unavailable.");
      }
      const vendorId = vendor.id;
      const response = await fetch("/api/offers/first-order-milk", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        cache: "no-store",
        body: JSON.stringify({ milkType: "cow", vendorId }),
      });
      const payload = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !payload.success) throw new Error(payload.error || "This gift is not available right now.");
      const refreshed = await fetch("/api/offers/first-order-milk", { cache: "no-store" });
      const refreshedPayload = await refreshed.json();
      const selection = refreshedPayload.data?.selection;
      if (!refreshed.ok || !refreshedPayload.success || selection?.milkType !== "cow" || selection.vendorId !== vendorId) {
        throw new Error("Your gift selection could not be confirmed. Please try again.");
      }
      setGiftSelection({ milkType: "cow", vendorId,
        savingsPaise: typeof refreshedPayload.data?.savingsPaise === "number" ? refreshedPayload.data.savingsPaise : null });
      setGiftAvailable(true);
      setGiftMessage("Your complimentary first-order gift has been added.");
    } catch (error) {
      setGiftMessage(error instanceof Error ? error.message : "Unable to add the complimentary gift.");
    } finally {
      setGiftSaving(false);
    }
  }
  const hasCompletePrices = items.every((item) => item.unitPriceInr !== null);
  const subtotalInr = items.reduce(
    (sum, item) => sum + (item.unitPriceInr ?? 0) * item.quantity,
    0,
  );
  const formatInr = (amount: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(amount);

  useEffect(() => {
    if (pathname.startsWith("/admin") || !isOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        closeBag();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, closeBag, pathname]);

  if (!isOpen) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-[#141923]/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="bag-drawer-title"
      onClick={closeBag}
    >
      <div
        className="flex h-full w-full max-w-md flex-col border-l border-[#E2E8F0] bg-white p-6 shadow-xl sm:p-7"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-[#E2E8F0] pb-4">
          <div>
            <h2 id="bag-drawer-title" className="text-2xl font-bold text-[#141923]">
              Selection Bag
            </h2>
            <p className="text-sm text-[#4D596B] tabular-nums">
              {totalCount === 0
                ? "No items selected yet"
                : `${totalCount} ${totalCount === 1 ? "item" : "items"} in your bag`}
            </p>
          </div>
          <button
            type="button"
            onClick={closeBag}
            aria-label="Close selection bag"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white text-[#141923] transition-colors hover:border-[#0284C7] hover:bg-[#F0F9FF]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center py-12 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF] text-[#0284C7]">
              <ShoppingBag className="h-7 w-7" aria-hidden="true" />
            </div>
            <h3 className="mt-4 text-xl font-bold text-[#141923]">
              Your bag is empty
            </h3>
            <p className="mt-2 max-w-xs text-sm text-[#4D596B]">
              Browse daily dairy staples, Bengali sweets, and fresh milk to build your order.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link
                href="/products"
                onClick={closeBag}
                className={buttonClasses("primary", "text-white no-underline")}
              >
                Browse Catalogue
              </Link>
              <Link
                href="/milk"
                onClick={closeBag}
                className={buttonClasses("secondary", "no-underline")}
              >
                Choose Milk
              </Link>
            </div>
            {giftSelection ? (
              <div className="mt-5 w-full rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-4 text-left">
                <p className="text-xs font-bold text-[#15803D]">FIRST ORDER GIFT SELECTED</p>
                <p className="mt-1 font-heading text-sm font-bold text-[#15803D]">Complimentary first-order gift</p>
                <p className="mt-1 text-xs text-[#4D596B]">It will be included with your first eligible paid order.</p>
              </div>
            ) : giftAvailable ? (
              <div className="mt-5 w-full rounded-2xl border border-dashed border-[#FCA5A5] bg-[#FEF2F2] p-4 text-left">
                <p className="text-xs font-bold text-[#15803D]">FIRST ORDER GIFT</p>
                <p className="mt-1 font-heading text-sm font-bold text-[#15803D]">Complimentary first-order gift</p>
                <button type="button" onClick={() => void addFreeCowMilkGift()} disabled={giftSaving || cowVendors.length === 0}
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#0284C7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-55">
                  {giftSaving ? "Adding gift…" : cowVendors.length ? "Select your free gift" : "Gift currently unavailable"}
                </button>
                {giftMessage ? <p role="status" className="mt-2 text-xs text-[#9D174D]">{giftMessage}</p> : null}
              </div>
            ) : null}
          </div>
        ) : (
          <>
            <div className="mt-4 flex items-center justify-between">
              <span className="text-xs font-medium text-[#4D596B]">
                Saved automatically
              </span>
              <button
                type="button"
                onClick={() => {
                  clearBag();
                }}
                className="text-xs font-semibold text-[#9D174D] underline-offset-4 hover:underline"
              >
                Clear bag
              </button>
            </div>

            <ul className="mt-3 flex-1 space-y-3 overflow-y-auto pr-1">
              {items.map((item) => (
                <li
                  key={item.key}
                  className="flex items-start gap-3 rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/55 p-3.5"
                >
                  <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-[#E2E8F0] bg-white">
                    <Image
                      src={resolveProductImage(item.productId, item.image)}
                      alt={item.name}
                      width={128}
                      height={128}
                      className="h-full w-full object-cover"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    {item.vendorName ? (
                      <p className="truncate text-xs font-semibold text-[#0284C7]">
                        {item.vendorName}
                      </p>
                    ) : null}
                    <p className="font-heading text-sm font-bold text-[#141923]">
                      {item.name}
                    </p>
                    <p className="text-xs text-[#4D596B]">{item.detail}</p>
                    <p className="mt-1 text-xs font-bold text-[#141923] tabular-nums">
                      {item.unitPriceInr !== null
                        ? `₹${(item.unitPriceInr * item.quantity).toFixed(2).replace(/\.00$/, "")}`
                        : "Rate confirmed at checkout"}
                    </p>
                  </div>

                  <div className="flex flex-col items-end gap-2">
                    <button
                      type="button"
                      onClick={() => removeItem(item.key)}
                      aria-label={`Remove ${item.name} from bag`}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#4D596B] transition-colors hover:bg-[#FFF5F8] hover:text-[#9D174D]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <div className="inline-flex items-center gap-1 rounded-xl border border-[#E2E8F0] bg-white px-1.5 py-1">
                      <button
                        type="button"
                        onClick={() => decrementItem(item.key)}
                        aria-label={`Decrease quantity of ${item.name}`}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#141923] transition-colors hover:bg-[#F0F9FF]"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="min-w-6 text-center text-sm font-semibold text-[#141923] tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => incrementItem(item.key)}
                        aria-label={`Increase quantity of ${item.name}`}
                        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#141923] transition-colors hover:bg-[#F0F9FF]"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
              {giftSelection ? (
                <li className="flex items-center gap-3 rounded-2xl border border-[#86EFAC] bg-[#F0FDF4] p-3.5">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-white text-2xl" aria-hidden="true">🥛</div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-[#15803D]">FIRST ORDER GIFT · FREE</p>
                    <p className="font-heading text-sm font-bold text-[#15803D]">Complimentary first-order gift</p>
                    <p className="mt-1 text-xs font-extrabold text-[#15803D]">₹0{giftSelection.savingsPaise ? ` · You save ₹${(giftSelection.savingsPaise/100).toFixed(2).replace(/\.00$/, "")}` : ""} · Added with your first paid order</p>
                  </div>
                </li>
              ) : giftAvailable ? (
                <li className="rounded-2xl border border-dashed border-[#86EFAC] bg-[#F0FDF4] p-4">
                  <p className="text-xs font-bold text-[#15803D]">FIRST ORDER GIFT</p>
                  <p className="mt-1 font-heading text-sm font-bold text-[#15803D]">Complimentary first-order gift</p>
                  <p className="mt-1 text-xs text-[#4D596B]">Get your complimentary gift with your first eligible paid order.</p>
                  <button type="button" onClick={() => void addFreeCowMilkGift()} disabled={giftSaving || cowVendors.length === 0}
                    className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#0284C7] px-4 py-2 text-sm font-semibold text-white disabled:opacity-55">
                    {giftSaving ? "Adding gift…" : cowVendors.length ? "Select your free gift" : "Gift currently unavailable"}
                  </button>
                  {giftMessage ? <p role="status" className="mt-2 text-xs text-[#9D174D]">{giftMessage}</p> : null}
                </li>
              ) : null}
            </ul>

            <div className="mt-4 space-y-3 border-t border-[#E2E8F0] pt-4">
              <div className="space-y-2 text-sm">
                <p className="font-semibold text-[#141923]">Price details</p>
                {items.map((item) => (
                  <div key={item.key} className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-[#4D596B]">{item.name}</p>
                      <p className="text-xs text-[#64748B]">{item.detail} · Qty {item.quantity}</p>
                    </div>
                    <p className="shrink-0 font-semibold text-[#141923] tabular-nums">
                      {item.unitPriceInr !== null ? formatInr(item.unitPriceInr * item.quantity) : "Confirming…"}
                    </p>
                  </div>
                ))}
                {giftSelection ? (
                  <div className="flex items-center justify-between gap-4">
                    <p className="text-[#15803D]">First-order gift</p>
                    <p className="font-semibold text-[#15803D] tabular-nums">₹0</p>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-4 border-t border-[#E2E8F0] pt-2">
                  <p className="text-[#15803D]">Delivery Charges</p>
                  <p className="font-bold text-[#15803D]">FREE</p>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-[#E2E8F0] pt-2">
                  <p className="text-[#15803D]">Platform Fee</p><p className="font-bold text-[#15803D]">FREE</p>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-[#E2E8F0] pt-2">
                  <p className="text-[#15803D]">Packaging Fee</p><p className="font-bold text-[#15803D]">FREE</p>
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-[#E2E8F0] pt-2 text-base">
                  <p className="font-bold text-[#141923]">Subtotal</p>
                  <p className="font-bold text-[#141923] tabular-nums">
                    {hasCompletePrices ? formatInr(subtotalInr) : "Confirming prices…"}
                  </p>
                </div>
              </div>
              <p className="text-xs text-[#4D596B]">
                Current catalogue prices are revalidated before your order is placed.
              </p>

              <DeliveryInfo showFee={false} />

              <Link
                href="/checkout"
                onClick={(event) => {
                  event.preventDefault();
                  closeBag();
                  void (async () => {
                    const saved = await flushCart();
                    if (!saved) {
                      window.alert("Your bag could not be saved. Please try again before checkout.");
                      return;
                    }
                    router.push("/checkout");
                  })();
                }}
                className={buttonClasses("primary", "w-full text-white no-underline")}
              >
                Continue to Checkout
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
