"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useBag } from "@/components/bag/BagContext";
import { DeliveryInfo } from "@/components/delivery/DeliveryInfo";
import { Button, buttonClasses } from "@/components/ui/button";
import { milkProductId } from "@/lib/bag";
import { resolveMilkImage } from "@/lib/product-media";
import {
  MILK_VOLUME_OPTIONS,
  deliveryFeeLabel,
  formatInr,
} from "@/lib/business";
import {
  formatQty,
  getMilkOptionPriceInr,
  getVisibleOptions,
  isMilkOrderingAvailable,
  isOrderableMilkQuantity,
  milkTypeLabel,
  type MilkOption,
  type MilkTypeFilter,
  type MilkVendor,
} from "@/lib/milk";
import { calculateMilkDeliveryPricePaise } from "@/lib/services/pricing-service";
import type { CanteenMilkData } from "@/lib/services/vendor-db-service";

type VendorOptionRowProps = {
  vendor: MilkVendor;
  option: MilkOption;
};

function VendorOptionRow({ vendor, option }: VendorOptionRowProps) {
  const { addItem } = useBag();
  const [litres, setLitres] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  const currentPriceInr = getMilkOptionPriceInr(option, litres);
  const selectedVariantId =
    litres === 0.5 ? option.variantId500ml : option.variantId1l;
  const selectedLabel = formatQty(litres);

  const handleAdd = () => {
    if (
      !isOrderableMilkQuantity(litres) ||
      !vendor.orderingEnabled ||
      !selectedVariantId ||
      currentPriceInr === null
    ) {
      return;
    }
    const typeName = milkTypeLabel(option.type);
    addItem({
      key: "milk:" + vendor.id + ":" + option.type + ":" + litres,
      kind: "milk",
      productId: milkProductId(vendor.id, option.type),
      productVariantId: selectedVariantId,
      name: typeName + " (" + selectedLabel + ")",
      image: resolveMilkImage(option.type),
      detail: typeName + " · " + selectedLabel + " per delivery",
      vendorName: vendor.name,
      milkType: option.type,
      litres,
      unitPriceInr: currentPriceInr,
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1200);
  };

  return (
    <div className="rounded-xl border border-[#E2E8F0] bg-[#F0F9FF]/70 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-base font-bold text-[#141923]">
          {milkTypeLabel(option.type)}
        </h3>
        <span className="text-sm font-bold text-[#141923] tabular-nums">
          {currentPriceInr !== null
            ? formatInr(currentPriceInr) + " / " + selectedLabel
            : "Rate unavailable"}
        </span>
      </div>

      <label className="mt-3 block">
        <span className="sr-only">
          Select milk volume for {vendor.name} {milkTypeLabel(option.type)}
        </span>
        <select
          value={String(litres)}
          onChange={(event) => setLitres(Number(event.target.value))}
          className="min-h-11 w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-sm font-medium text-[#141923] focus:border-[#0284C7] focus:outline-none"
          disabled={!vendor.orderingEnabled}
        >
          {MILK_VOLUME_OPTIONS.map((volume) => (
            <option key={volume.litres} value={String(volume.litres)}>
              {volume.label}
            </option>
          ))}
        </select>
      </label>

      <p className="mt-2 text-xs text-[#4D596B]">
        {currentPriceInr !== null
          ? "Selected: " +
            selectedLabel +
            " · Final price: " +
            formatInr(currentPriceInr)
          : "Live price is unavailable for this selection."}
      </p>

      <button
        type="button"
        onClick={handleAdd}
        disabled={
          !vendor.orderingEnabled ||
          !selectedVariantId ||
          currentPriceInr === null
        }
        className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#0284C7] px-4 py-2 text-sm font-semibold whitespace-nowrap text-white transition-colors hover:bg-[#0369A1] disabled:opacity-60"
      >
        {justAdded
          ? "Added to Bag"
          : currentPriceInr !== null
            ? "Add " + selectedLabel + " to Bag · " + formatInr(currentPriceInr)
            : "Price unavailable"}
      </button>
    </div>
  );
}

function CanteenMilkCard({
  canteenMilkVendor,
}: {
  canteenMilkVendor: CanteenMilkData;
}) {
  const { addItem } = useBag();
  const [litres, setLitres] = useState(1);
  const [justAdded, setJustAdded] = useState(false);

  const half = canteenMilkVendor.pricing.find((price) => price.litres === 0.5);
  const one = canteenMilkVendor.pricing.find((price) => price.litres === 1);
  const reference = litres === 0.5 ? half : one;
  const pricePaise =
    half && one
      ? calculateMilkDeliveryPricePaise({
          litres,
          price500mlPaise: Math.round(half.milkPriceInr * 100),
          delivery500mlPaise: Math.round(half.deliveryFeeInr * 100),
          price1lPaise: Math.round(one.milkPriceInr * 100),
          delivery1lPaise: Math.round(one.deliveryFeeInr * 100),
        })
      : null;
  const currentPriceInr = pricePaise === null ? null : pricePaise / 100;
  const selectedLabel = formatQty(litres);

  if (!reference || !canteenMilkVendor.orderable) return null;

  const handleAddCanteen = () => {
    if (
      !reference.productVariantId ||
      currentPriceInr === null ||
      !isOrderableMilkQuantity(litres)
    ) {
      return;
    }
    addItem({
      key: "milk:" + canteenMilkVendor.id + ":canteen:" + litres,
      kind: "milk",
      productId: milkProductId(canteenMilkVendor.id, "canteen"),
      productVariantId: reference.productVariantId,
      name: "Canteen Milk (" + selectedLabel + ")",
      image: resolveMilkImage("canteen"),
      detail:
        "Canteen Milk · " + selectedLabel + " per delivery (delivery fee included)",
      vendorName: canteenMilkVendor.name,
      milkType: "canteen",
      litres,
      unitPriceInr: currentPriceInr,
    });
    setJustAdded(true);
    window.setTimeout(() => setJustAdded(false), 1200);
  };

  return (
    <section
      aria-labelledby="canteen-milk-title"
      className="mt-6 rounded-2xl border border-[#FBCFE8] bg-[#FFF5F8]/70 p-5 sm:p-6"
    >
      <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
        Separate single-vendor arrangement
      </p>
      <div className="mt-1 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="canteen-milk-title" className="text-xl font-bold text-[#141923]">
            {canteenMilkVendor.name}
          </h2>
          <p className="mt-1 text-sm text-[#4D596B]">
            Budget milk supply. Delivery component is included in the displayed per-delivery price.
          </p>
        </div>
        <span className="rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#0F5132]">
          Confirmed Pricing
        </span>
      </div>

      <div className="mt-4 rounded-xl border border-[#E2E8F0] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-bold text-[#141923]">Canteen Milk</h3>
          <span className="text-sm font-bold text-[#141923] tabular-nums">
            {currentPriceInr !== null
              ? formatInr(currentPriceInr) + " / delivery"
              : "Rate unavailable"}
          </span>
        </div>

        <label className="mt-3 block">
          <span className="sr-only">Select canteen milk volume</span>
          <select
            value={String(litres)}
            onChange={(event) => setLitres(Number(event.target.value))}
            className="min-h-11 w-full rounded-xl border border-[#CBD5E1] bg-white px-3.5 text-sm font-medium text-[#141923] focus:border-[#0284C7] focus:outline-none"
          >
            {MILK_VOLUME_OPTIONS.map((volume) => (
              <option key={volume.litres} value={String(volume.litres)}>
                {volume.label}
              </option>
            ))}
          </select>
        </label>

        <p className="mt-2 text-xs text-[#4D596B]">
          {currentPriceInr !== null
            ? "Selected: " +
              selectedLabel +
              " · Final price: " +
              formatInr(currentPriceInr)
            : "Live price unavailable."}
        </p>

        <button
          type="button"
          onClick={handleAddCanteen}
          disabled={!reference.productVariantId || currentPriceInr === null}
          className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-[#0284C7] px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] disabled:opacity-60"
        >
          {justAdded
            ? "Added to Bag"
            : currentPriceInr !== null
              ? "Add " + selectedLabel + " to Bag · " + formatInr(currentPriceInr)
              : "Price unavailable"}
        </button>
      </div>
    </section>
  );
}

export function MilkVendorSelector() {
  const [filter, setFilter] = useState<MilkTypeFilter>(() => {
    if (typeof window === "undefined") return "all";
    const requestedType = new URLSearchParams(window.location.search).get("type");
    return requestedType === "cow" || requestedType === "buffalo" || requestedType === "canteen" ? requestedType : "all";
  });
  const [milkVendors, setMilkVendors] = useState<readonly MilkVendor[]>([]);
  const [canteenVendor, setCanteenVendor] = useState<CanteenMilkData | null>(
    null,
  );
  const [catalogueStatus, setCatalogueStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [reloadToken, setReloadToken] = useState(0);
  const { items, incrementItem, decrementItem, removeItem, openBag } = useBag();

  const orderingAvailable = isMilkOrderingAvailable(milkVendors);
  const availableVendorCount = milkVendors.filter(
    (vendor) => vendor.orderingEnabled,
  ).length;
  const pendingVendorCount = milkVendors.length - availableVendorCount;

  useEffect(() => {
    let active = true;
    async function loadMilkCatalogue() {
      setCatalogueStatus("loading");
      try {
        const [vendorsResponse, canteenResponse] = await Promise.all([
          fetch("/api/vendors/milk", { cache: "no-store" }),
          fetch("/api/canteen", { cache: "no-store" }),
        ]);
        const [vendorsPayload, canteenPayload] = await Promise.all([
          vendorsResponse.json() as Promise<{
            success: boolean;
            data?: { vendors: MilkVendor[] };
            error?: string;
          }>,
          canteenResponse.json() as Promise<{
            success: boolean;
            data?: { vendor: CanteenMilkData };
            error?: string;
          }>,
        ]);
        if (
          !vendorsResponse.ok ||
          !canteenResponse.ok ||
          !vendorsPayload.success ||
          !canteenPayload.success ||
          !vendorsPayload.data ||
          !canteenPayload.data
        ) {
          throw new Error(
            vendorsPayload.error ||
              canteenPayload.error ||
              "Milk catalogue is unavailable.",
          );
        }
        if (!active) return;
        setMilkVendors(vendorsPayload.data.vendors);
        setCanteenVendor(canteenPayload.data.vendor);
        setCatalogueStatus("ready");
      } catch {
        if (active) setCatalogueStatus("error");
      }
    }
    void loadMilkCatalogue();
    return () => {
      active = false;
    };
  }, [reloadToken]);

  const milkItems = useMemo(
    () => items.filter((item) => item.kind === "milk"),
    [items],
  );

  const totalLitres = useMemo(
    () =>
      milkItems.reduce(
        (sum, item) => sum + (item.litres ?? 0) * item.quantity,
        0,
      ),
    [milkItems],
  );

  return (
    <div className="grid items-start gap-8 lg:grid-cols-[1fr_22rem]">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div
            role="group"
            aria-label="Filter milk vendors by milk type"
            className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-[#E2E8F0] bg-white p-1.5"
          >
            {(["all", "cow", "buffalo", "canteen"] as const).map((type) => {
              const active = filter === type;
              return (
                <button
                  key={type}
                  type="button"
                  onClick={() => setFilter(type)}
                  aria-pressed={active}
                  className={`min-h-11 shrink-0 rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? "bg-[#0284C7] text-white"
                      : "text-[#141923] hover:bg-[#F0F9FF]"
                  }`}
                >
                  {type === "all" ? "All Milk" : milkTypeLabel(type)}
                </button>
              );
            })}
          </div>

          <span className="rounded-lg bg-[#ECFDF5] px-3 py-1.5 text-xs font-semibold text-[#0F5132]">
            {availableVendorCount} vendors available
            {pendingVendorCount > 0 ? ` · ${pendingVendorCount} awaiting rates` : ""}
          </span>
        </div>

        {catalogueStatus === "loading" ? (
          <p
            role="status"
            className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-5 text-sm text-[#4D596B]"
          >
            Loading live milk vendors and prices…
          </p>
        ) : null}

        {catalogueStatus === "error" ? (
          <div
            role="alert"
            className="mt-6 rounded-2xl border border-[#FBCFE8] bg-[#FFF5F8] p-5 text-sm text-[#141923]"
          >
            <p>Milk pricing is temporarily unavailable. Please try again.</p>
            <Button
              variant="primary"
              onClick={() => setReloadToken((value) => value + 1)}
              className="mt-3"
            >
              Retry
            </Button>
          </div>
        ) : null}

        {catalogueStatus === "ready" ? (
          <>
            {filter !== "canteen" ? <div className="mt-6 grid gap-6 md:grid-cols-2">
              {milkVendors.map((vendor) => {
                const visibleOptions = getVisibleOptions(vendor, filter);
                const pending = vendor.mappingStatus === "pending-verification";
                return (
                  <section
                    key={vendor.id}
                    aria-labelledby={`vendor-${vendor.id}`}
                    className="flex flex-col rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:p-6"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#0284C7]">
                          Dairybuy Milk Vendor
                        </p>
                        <h2
                          id={`vendor-${vendor.id}`}
                          className="mt-1 text-xl font-bold text-[#141923]"
                        >
                          {vendor.name}
                        </h2>
                        <p className="mt-1 text-sm text-[#4D596B]">
                          {vendor.summary}
                        </p>
                      </div>
                      {vendor.orderingEnabled ? (
                        <span className="shrink-0 rounded-lg bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#0F5132]">
                          Available
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-lg bg-[#FFF5F8] px-2.5 py-1 text-xs font-semibold text-[#9D174D]">
                          Rates Pending
                        </span>
                      )}
                    </div>

                    <div className="mt-5 grid gap-3">
                      {pending ? (
                        <>
                          <p
                            role="note"
                            className="rounded-xl border border-[#FBCFE8] bg-[#FFF5F8]/70 p-4 text-sm leading-relaxed text-[#4D596B]"
                          >
                            {vendor.pendingReason ||
                              "Rates are awaiting owner confirmation."}{" "}
                            This vendor will become orderable as soon as its confirmed rates are added.
                          </p>
                          <button
                            type="button"
                            disabled
                            aria-disabled="true"
                            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-sm font-semibold text-[#4D596B] opacity-80"
                          >
                            Unavailable for now
                          </button>
                        </>
                      ) : null}

                      {!pending
                        ? visibleOptions.map((option) => (
                            <VendorOptionRow
                              key={option.type}
                              vendor={vendor}
                              option={option}
                            />
                          ))
                        : null}
                    </div>
                  </section>
                );
              })}
            </div> : null}
            {(filter === "all" || filter === "canteen") && canteenVendor?.orderable ? (
              <CanteenMilkCard canteenMilkVendor={canteenVendor} />
            ) : null}
          </>
        ) : null}
      </div>

      <aside
        aria-label="Selected milk summary"
        className="rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/60 p-5 sm:p-6 lg:sticky lg:top-28"
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
          <h2 className="flex items-center gap-2 text-xl font-bold text-[#141923]">
            <ShoppingBag className="h-5 w-5 text-[#0284C7]" aria-hidden="true" />
            <span>Milk Selection</span>
          </h2>
          {milkItems.length > 0 ? (
            <span className="text-xs font-semibold text-[#4D596B] tabular-nums">
              {formatQty(Number(totalLitres.toFixed(2)))} total
            </span>
          ) : null}
        </div>

        {milkItems.length === 0 ? (
          <p className="mt-4 text-sm text-[#4D596B]">
            {orderingAvailable
              ? "No milk added yet. Pick a vendor, choose cow or buffalo milk, and select 500 ml to 10 L."
              : "Milk selection is temporarily unavailable pending vendor confirmation, so nothing has been added."}
          </p>
        ) : (
          <>
            <ul className="mt-4 space-y-3">
              {milkItems.map((item) => (
                <li
                  key={item.key}
                  className="rounded-xl border border-[#E2E8F0] bg-white p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-[#0284C7]">
                        {item.vendorName}
                      </p>
                      <p className="text-sm font-bold text-[#141923]">
                        {item.milkType ? milkTypeLabel(item.milkType) : item.name}{" "}
                        · {item.litres ? formatQty(item.litres) : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(item.key)}
                      aria-label={`Remove ${item.name}`}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#4D596B] hover:bg-[#FFF5F8] hover:text-[#9D174D]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>

                  <div className="mt-2.5 flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#141923] tabular-nums">
                      {item.unitPriceInr !== null
                        ? `₹${item.unitPriceInr * item.quantity + (item.deliveryFeeInr ?? 0)}`
                        : "Rate confirmed at checkout"}
                    </span>
                    <div className="inline-flex items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F0F9FF]/50 px-1.5 py-0.5">
                      <button
                        type="button"
                        onClick={() => decrementItem(item.key)}
                        aria-label={`Decrease packs of ${item.name}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[#141923] hover:bg-white"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="min-w-5 text-center text-xs font-bold text-[#141923] tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => incrementItem(item.key)}
                        aria-label={`Increase packs of ${item.name}`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded text-[#141923] hover:bg-white"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-1.5 border-t border-[#E2E8F0] pt-4 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-[#4D596B]">Total milk volume</dt>
                <dd className="font-semibold text-[#141923] tabular-nums">
                  {formatQty(Number(totalLitres.toFixed(2)))}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-[#4D596B]">Delivery fee</dt>
                <dd className="font-semibold text-[#141923]">
                  {deliveryFeeLabel()}
                </dd>
              </div>
            </dl>

            <div className="mt-4 grid gap-2.5">
              <Link
                href="/checkout"
                className={buttonClasses("primary", "w-full no-underline")}
              >
                Continue to Checkout
              </Link>
              <Button variant="secondary" onClick={openBag} className="w-full">
                Open Full Selection Bag
              </Button>
            </div>
          </>
        )}

        <DeliveryInfo className="mt-4" />
      </aside>
    </div>
  );
}
