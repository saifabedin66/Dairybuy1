"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, Minus, Plus, ShoppingBag } from "lucide-react";
import { useBag } from "@/components/bag/BagContext";
import { milkProductId } from "@/lib/bag";
import {
  MILK_VOLUME_OPTIONS,
  formatInr,
} from "@/lib/business";
import {
  formatQty,
  getMilkOptionPriceInr,
  isOrderableMilkQuantity,
  milkTypeLabel,
  type MilkType,
  type MilkVendor,
} from "@/lib/milk";
import type { CanteenMilkData } from "@/lib/services/vendor-db-service";
import { calculateMilkDeliveryBreakdownPaise } from "@/lib/services/pricing-service";

type HomeMilkConfiguratorProps = {
  milkVendors: readonly MilkVendor[];
  canteenVendor: CanteenMilkData | null;
};

type MilkQuote = {
  key: string;
  status: "ready" | "error";
  unitPricePaise?: number;
  lineTotalPaise?: number;
  error?: string;
  deliveryFeePaise?: number;
};

async function fetchMilkQuote(input: {
  key: string;
  productVariantId: string;
  vendorId: string;
  milkType: MilkType;
  litres: number;
  quantity: number;
  signal?: AbortSignal;
}) {
  const response = await fetch("/api/cart/validate", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    cache: "no-store",
    ...(input.signal ? { signal: input.signal } : {}),
    body: JSON.stringify({
      items: [{
        key: input.key,
        productVariantId: input.productVariantId,
        vendorId: input.vendorId,
        milkType: input.milkType,
        litres: input.litres,
        quantity: input.quantity,
      }],
    }),
  });
  const payload = await response.json() as {
    success?: boolean;
    error?: string;
    data?: {
      errors?: string[];
      items?: Array<{ unitPricePaise: number; lineTotalPaise: number; deliveryFeePaise: number }>;
    };
  };
  const item = payload.data?.items?.[0];
  if (!response.ok || !payload.success || !item ||
      !Number.isSafeInteger(item.unitPricePaise) ||
      !Number.isSafeInteger(item.lineTotalPaise)) {
    throw new Error(payload.data?.errors?.[0] || payload.error || "Live milk price is unavailable.");
  }
  return item;
}

function previewCanteenPrice(pricing: CanteenMilkData["pricing"], litres: number) {
  const half = pricing.find((price) => price.litres === 0.5);
  const one = pricing.find((price) => price.litres === 1);
  if (!half || !one) return null;
  const breakdown = calculateMilkDeliveryBreakdownPaise({
    litres,
    price500mlPaise: Math.round(half.milkPriceInr * 100),
    delivery500mlPaise: Math.round(half.deliveryFeeInr * 100),
    price1lPaise: Math.round(one.milkPriceInr * 100),
    delivery1lPaise: Math.round(one.deliveryFeeInr * 100),
  });
  if (!breakdown) return null;
  return {
    total: breakdown.totalPaise / 100,
    deliveryFee: breakdown.deliveryFeePaise / 100,
  };
}

export function HomeMilkConfigurator({
  milkVendors,
  canteenVendor,
}: HomeMilkConfiguratorProps) {
  const { addItem, openBag, getQuantity } = useBag();

  const [milkType, setMilkType] = useState<MilkType>("cow");
  const [litres, setLitres] = useState<number>(1);
  const [quantity, setQuantity] = useState<number>(1);

  const availableVendors = useMemo(() => {
    if (milkType === "canteen") return [];
    return milkVendors.filter((vendor) =>
      vendor.verifiedOptions.some((option) => option.type === milkType),
    );
  }, [milkType, milkVendors]);

  const [preferredVendorId, setSelectedVendorId] = useState<string>(
    () => milkVendors.find((vendor) => vendor.orderingEnabled)?.id ?? "",
  );

  const activeVendor = useMemo(() => {
    if (milkType === "canteen") return null;
    return (
      availableVendors.find(
        (vendor) => vendor.id === preferredVendorId && vendor.orderingEnabled,
      ) ??
      availableVendors.find((vendor) => vendor.orderingEnabled) ??
      availableVendors[0] ??
      null
    );
  }, [availableVendors, milkType, preferredVendorId]);

  const activeOption = useMemo(() => {
    if (!activeVendor || milkType === "canteen") return null;
    return (
      activeVendor.verifiedOptions.find((option) => option.type === milkType) ??
      null
    );
  }, [activeVendor, milkType]);

  const canteenHalf = canteenVendor?.pricing.find((price) => price.litres === 0.5);
  const canteenOne = canteenVendor?.pricing.find((price) => price.litres === 1);

  const canteenReference = litres === 0.5 ? canteenHalf : canteenOne;
  const canteenPreview = canteenVendor ? previewCanteenPrice(canteenVendor.pricing, litres) : null;
  const selectedVendor = milkType === "canteen" ? canteenVendor : activeVendor;
  const selectedVendorId = selectedVendor?.id ?? "";
  const selectedVariantId = milkType === "canteen"
    ? canteenReference?.productVariantId ?? ""
    : litres === 0.5
      ? activeOption?.variantId500ml ?? ""
      : activeOption?.variantId1l ?? "";
  const selectedLabel = formatQty(litres);
  const selectionKey = [milkType, selectedVendorId, selectedVariantId, litres, quantity].join(":");
  const [quote, setQuote] = useState<MilkQuote | null>(null);
  const [adding, setAdding] = useState(false);
  const addingRef = useRef(false);
  const [offerSaving, setOfferSaving] = useState(false);
  const [offerMessage, setOfferMessage] = useState("");
  const [offerSaved, setOfferSaved] = useState(false);
  const [offerAvailable, setOfferAvailable] = useState(false);

  useEffect(() => {
    let active = true;
    void fetch("/api/offers/first-order-milk", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ success?: boolean; data?: { active?: boolean } }>)
      .then((payload) => { if (active) setOfferAvailable(payload.success === true && payload.data?.active === true); })
      .catch(() => { if (active) setOfferAvailable(false); });
    return () => { active = false; };
  }, []);

  async function chooseComplimentaryMilk() {
    if (!selectedVendorId || !selectedVariantId || offerSaving) return;
    setOfferSaving(true);
    setOfferMessage("");
    setOfferSaved(false);
    try {
      const response = await fetch("/api/offers/first-order-milk", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        cache: "no-store",
        body: JSON.stringify({ milkType, vendorId: selectedVendorId }),
      });
      const payload = await response.json() as { success?: boolean; error?: string };
      if (!response.ok || !payload.success) {
        if (response.status === 401) {
          throw new Error("Sign in first, then choose your free 250 ml milk.");
        }
        throw new Error(payload.error || "This offer is not available right now.");
      }
      setOfferSaved(true);
      setOfferMessage("Your free 250 ml " + milkType + " milk from " + (selectedVendor?.name ?? "your selected supplier") + " is saved for your first paid order.");
    } catch (error) {
      setOfferMessage(error instanceof Error ? error.message : "Unable to save your offer selection.");
    } finally {
      setOfferSaving(false);
    }
  }

  useEffect(() => {
    if (!selectedVendorId || !selectedVariantId || !isOrderableMilkQuantity(litres)) {
      return;
    }
    const controller = new AbortController();
    void fetchMilkQuote({
      key: "milk:" + selectedVendorId + ":" + milkType + ":" + litres,
      productVariantId: selectedVariantId,
      vendorId: selectedVendorId,
      milkType,
      litres,
      quantity,
      signal: controller.signal,
    }).then((result) => {
      setQuote({
        key: selectionKey,
        status: "ready",
        unitPricePaise: result.unitPricePaise,
        lineTotalPaise: result.lineTotalPaise,
        deliveryFeePaise: result.deliveryFeePaise,
      });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      setQuote({
        key: selectionKey,
        status: "error",
        error: error instanceof Error ? error.message : "Live milk price is unavailable.",
      });
    });
    return () => controller.abort();
  }, [selectionKey, selectedVendorId, selectedVariantId, milkType, litres, quantity]);

  const currentQuote = quote?.key === selectionKey ? quote : null;
  const isQuotePending = currentQuote === null &&
    Boolean(selectedVendorId && selectedVariantId && isOrderableMilkQuantity(litres));
  const unitPriceInr = currentQuote?.status === "ready" && currentQuote.unitPricePaise !== undefined
    ? currentQuote.unitPricePaise / 100
    : null;
  const totalInr = currentQuote?.status === "ready" && currentQuote.lineTotalPaise !== undefined
    ? currentQuote.lineTotalPaise / 100
    : null;
  const canAdd = Boolean(
    currentQuote?.status === "ready" && selectedVendorId && selectedVariantId && !adding,
  );
  const selectedBagKey = selectedVendorId
    ? "milk:" + selectedVendorId + ":" + milkType + ":" + litres
    : "";
  const alreadyInBag = Boolean(selectedBagKey && getQuantity(selectedBagKey) > 0);

  async function handleAddToBag() {
    if (addingRef.current || !canAdd || !selectedVendorId || !selectedVariantId) return;
    addingRef.current = true;
    setAdding(true);
    try {
      const verified = await fetchMilkQuote({
        key: "milk:" + selectedVendorId + ":" + milkType + ":" + litres,
        productVariantId: selectedVariantId,
        vendorId: selectedVendorId,
        milkType,
        litres,
        quantity,
      });
      const vendorName = milkType === "canteen" ? canteenVendor?.name : activeVendor?.name;
      if (!vendorName) throw new Error("The selected milk supplier is no longer available.");
      const label = milkTypeLabel(milkType);
      addItem({
        key: "milk:" + selectedVendorId + ":" + milkType + ":" + litres,
        kind: "milk",
        productId: milkProductId(selectedVendorId, milkType),
        productVariantId: selectedVariantId,
        name: label + " (" + selectedLabel + ")",
        image: "/images/products/milk.jpg",
        detail: label + " · " + selectedLabel + " per delivery",
        vendorName,
        milkType,
        litres,
        unitPriceInr: verified.unitPricePaise / 100,
        quantity,
      });
      openBag();
    } catch (error) {
      setQuote({
        key: selectionKey,
        status: "error",
        error: error instanceof Error ? error.message : "Unable to verify this milk price.",
      });
    } finally {
      addingRef.current = false;
      setAdding(false);
    }
  }

  return (
    <div className="rounded-3xl border border-[#BAE6FD] bg-white p-5 shadow-soft sm:p-8">
      <div className="grid gap-8 lg:grid-cols-[1.15fr_0.85fr] lg:items-start">
        <div className="space-y-6">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              Step 1 · Choose Milk Type
            </p>
            <div
              role="group"
              aria-label="Choose milk type"
              className="mt-2.5 grid grid-cols-3 gap-2"
            >
              {(["cow", "buffalo", "canteen"] as const).map((type) => {
                const isSelected = milkType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setMilkType(type)}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors sm:text-sm ${
                      isSelected
                        ? "border-[#0284C7] bg-[#0284C7] text-white"
                        : "border-[#E2E8F0] bg-[#F8FAFC] text-[#141923] hover:border-[#0284C7] hover:bg-[#F0F9FF]"
                    }`}
                  >
                    {milkTypeLabel(type)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
                Step 2 · Select Quantity (500 ml to 10 L)
              </p>
              <span className="text-xs font-medium text-[#4D596B]">
                Selected: <strong className="text-[#141923]">{selectedLabel}</strong>
              </span>
            </div>

            <label className="mt-2.5 block">
              <span className="sr-only">Select delivery volume from 500 ml to 10 L</span>
              <select
                value={String(litres)}
                onChange={(event) => setLitres(Number(event.target.value))}
                aria-label="Select delivery volume from 500 ml to 10 L"
                className="min-h-12 w-full rounded-xl border border-[#CBD5E1] bg-white px-4 text-sm font-semibold text-[#141923] focus:border-[#0284C7] focus:outline-none focus:ring-2 focus:ring-[#BAE6FD]"
              >
                {MILK_VOLUME_OPTIONS.map((volume) => (
                  <option key={volume.litres} value={String(volume.litres)}>
                    {volume.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              Step 3 · {milkType === "canteen" ? "Supply Centre" : "Milk Vendor"}
            </p>

            {milkType === "canteen" ? (
              <div className="mt-2.5 rounded-2xl border border-[#FBCFE8] bg-[#FFF5F8] p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-heading text-base font-bold text-[#141923]">
                      {canteenVendor?.name ?? "Canteen Milk Centre"}
                    </h3>
                    <p className="mt-1 text-xs text-[#4D596B]">
                      Single-vendor budget milk centre. {canteenPreview ? `Delivery is ${canteenPreview.deliveryFee === 0 ? "FREE" : formatInr(canteenPreview.deliveryFee)}.` : "Price unavailable."}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-[#141923] tabular-nums whitespace-nowrap">
                    {canteenPreview ? formatInr(canteenPreview.total) : "Unavailable"}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mt-2.5 grid gap-2.5 sm:grid-cols-3">
                {availableVendors.map((vendor) => {
                  const isSelected = activeVendor?.id === vendor.id;
                  const vendorOption = vendor.verifiedOptions.find((option) => option.type === milkType);
                  const vendorPrice = vendorOption ? getMilkOptionPriceInr(vendorOption, litres) : null;
                  const vendorDeliveryPaise = litres === 0.5
                    ? vendorOption?.delivery500mlPaise
                    : vendorOption?.delivery1lPaise;
                  return (
                    <button
                      key={vendor.id}
                      type="button"
                      aria-pressed={isSelected}
                      disabled={!vendor.orderingEnabled}
                      onClick={() => setSelectedVendorId(vendor.id)}
                      className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-colors ${
                        isSelected
                          ? "border-[#0284C7] bg-[#F0F9FF] ring-1 ring-[#0284C7]"
                          : "border-[#E2E8F0] bg-white hover:border-[#0284C7]/60"
                      } disabled:opacity-55`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-heading text-sm font-bold leading-snug text-[#141923]">
                          {vendor.name}
                        </span>
                        {isSelected ? (
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-[#0284C7]"
                            aria-hidden="true"
                          />
                        ) : null}
                      </div>
                      <div className="mt-2.5 flex items-baseline justify-between gap-2">
                        <span className="text-base font-bold text-[#141923] tabular-nums">
                          {vendorPrice !== null ? formatInr(vendorPrice) : "Unavailable"}
                        </span>
                        <span className="text-[0.72rem] font-medium text-[#4D596B]">
                          / {selectedLabel}
                        </span>
                      </div>
                      <span className="mt-1 text-[0.68rem] font-medium text-[#64748B]">
                        {vendorDeliveryPaise !== null && vendorDeliveryPaise !== undefined
                          ? `Includes ${formatInr(vendorDeliveryPaise / 100)} delivery`
                          : "Price unavailable"}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/75 p-5 sm:p-6">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
              Verified Order Summary
            </p>
            <h3 className="mt-1.5 font-heading text-xl font-bold text-[#141923]">
              {milkTypeLabel(milkType)} · {selectedLabel}
            </h3>
            <p className="mt-1 text-sm text-[#4D596B]">
              {milkType === "canteen"
                ? (canteenVendor?.name ?? "Canteen Milk Centre")
                : (activeVendor?.name ?? "Select a milk vendor")}
            </p>

            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-white px-4 py-3">
              <span className="text-sm font-medium text-[#141923]">Packs</span>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease milk quantity"
                  disabled={quantity <= 1}
                  onClick={() => setQuantity((value) => Math.max(1, value - 1))}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#141923] hover:bg-[#F0F9FF] disabled:opacity-40"
                >
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <span className="min-w-6 text-center text-sm font-bold text-[#141923] tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  aria-label="Increase milk quantity"
                  disabled={quantity >= 20}
                  onClick={() => setQuantity((value) => Math.min(20, value + 1))}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#141923] hover:bg-[#F0F9FF] disabled:opacity-40"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {offerAvailable ? (
              <div className="mt-4 rounded-xl border border-[#FBCFE8] bg-[#FFF5F8] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wide text-[#9D174D]">FIRST ORDER GIFT</span>
                  <span className="rounded-full bg-white px-2.5 py-1 text-xs font-extrabold text-[#9D174D]">FREE · 250 ml</span>
                </div>
                <p className="mt-2 text-sm font-semibold text-[#141923]">
                  {milkTypeLabel(milkType)} from {selectedVendor?.name ?? "your selected supplier"}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#4D596B]">
                  {milkType === "canteen" ? "Your complimentary pack will come from the Canteen Milk Centre." : "Choose your preferred vendor for the complimentary 250 ml pack."} Available to first-time customers with their first paid order, while the first 100 offers last.
                </p>
                <button
                  type="button"
                  onClick={chooseComplimentaryMilk}
                  disabled={!selectedVendor || !selectedVendorId || !selectedVariantId || offerSaving || (milkType === "canteen" ? !canteenVendor?.orderable : !activeVendor?.orderingEnabled)}
                  className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-[#E11D48] bg-white px-3 py-2 text-sm font-bold text-[#BE123C] disabled:opacity-55"
                >
                  {offerSaving ? "Saving selection…" : offerSaved ? "Gift selection saved" : "Choose this free 250 ml"}
                </button>
                {offerMessage ? (
                  <p role={offerSaved ? "status" : "alert"} className="mt-2 text-xs font-medium text-[#9D174D]">{offerMessage}</p>
                ) : null}
              </div>
            ) : null}

            <dl className="mt-4 space-y-2 border-t border-[#E2E8F0] pt-4 text-sm">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#4D596B]">Product amount · {quantity} pack{quantity === 1 ? "" : "s"}</dt>
                <dd className="font-semibold text-[#141923]">{unitPriceInr !== null ? formatInr(unitPriceInr * quantity) : "—"}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-[#4D596B]">Delivery fee</dt>
                <dd className="font-semibold text-[#141923]">{currentQuote?.status === "ready" && currentQuote.deliveryFeePaise !== undefined ? currentQuote.deliveryFeePaise === 0 ? "FREE" : formatInr(currentQuote.deliveryFeePaise / 100) : "—"}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-[#4D596B]">Total payable</dt>
                <dd className="text-2xl font-bold text-[#141923] tabular-nums">
                  {totalInr !== null ? formatInr(totalInr) : isQuotePending ? "Checking…" : "Rate unavailable"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-5 space-y-2.5">
            <button
              type="button"
              disabled={adding || (!canAdd && !alreadyInBag)}
              onClick={alreadyInBag ? openBag : handleAddToBag}
              className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0284C7] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] disabled:opacity-55"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {adding ? "Verifying & adding…" : alreadyInBag ? "Go to Cart" : totalInr !== null ? "Add to Bag · " + formatInr(totalInr) : isQuotePending ? "Verifying live price…" : "Price unavailable"}
              </span>
            </button>

            <Link
              href="/milk"
              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 text-xs font-semibold text-[#0284C7] no-underline hover:underline"
            >
              <span>Compare all vendors &amp; rate chart</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            {currentQuote?.status === "error" ? (
              <p role="alert" className="text-xs font-medium text-[#9D174D]">
                {currentQuote.error}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
