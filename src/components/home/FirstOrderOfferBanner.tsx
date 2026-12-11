"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useBag } from "@/components/bag/BagContext";
import { parseMilkProductId } from "@/lib/bag";
import { Container } from "@/components/brand/Container";

export function FirstOrderOfferBanner() {
  const { items, openBag } = useBag();
  const [active, setActive] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let current = true;
    void fetch("/api/offers/first-order-milk", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ success?: boolean; data?: { active?: boolean; remaining?: number } }>)
      .then((payload) => {
        if (!current) return;
        const isActive = payload.success === true && payload.data?.active === true;
        setActive(isActive);
        setRemaining(typeof payload.data?.remaining === "number" ? payload.data.remaining : null);
      })
      .catch(() => { if (current) { setActive(false); setRemaining(null); } });
    return () => { current = false; };
  }, []);


  async function handleGiftClick() {
    if (saving) return;
    setSaving(true);
    setMessage("");
    try {
      const vendorsResponse = await fetch("/api/vendors/milk", { cache: "no-store" });
      const vendorsPayload = await vendorsResponse.json();
      if (!vendorsResponse.ok || !vendorsPayload.success) throw new Error("Milk vendors are temporarily unavailable.");
      const vendors = Array.isArray(vendorsPayload.data?.vendors) ? vendorsPayload.data.vendors : [];
      const availableCowVendors = vendors.filter((vendor: { orderingEnabled?: boolean; id?: string; verifiedOptions?: Array<{ type?: string; variantId500ml?: string | null }> }) =>
        vendor.orderingEnabled && vendor.verifiedOptions?.some((option) => option.type === "cow" && Boolean(option.variantId500ml)));
      const paidMilkItem = items.find((item) => item.kind === "milk");
      const paidVendorId = paidMilkItem ? parseMilkProductId(paidMilkItem.productId)?.vendorId : undefined;
      const cowVendor = availableCowVendors.find((vendor: { id?: string }) => vendor.id === paidVendorId) ?? availableCowVendors[0];
      if (!cowVendor?.id) throw new Error("Free Cow Milk is currently unavailable.");
      const response = await fetch("/api/offers/first-order-milk", {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        cache: "no-store", body: JSON.stringify({ milkType: "cow", vendorId: cowVendor.id }),
      });
      const payload = await response.json() as { success?: boolean; error?: string };
      if (response.status === 401) {
        window.location.assign("/login?next=%2F");
        return;
      }
      if (!response.ok || !payload.success) throw new Error(payload.error || "This offer is not available right now.");
      setMessage("Free 250 ml Cow Milk is selected. It will be added with your first eligible paid order.");
      window.dispatchEvent(new Event("dairybuy:offer-selection-updated"));
      openBag();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to select your free milk.");
    } finally {
      setSaving(false);
    }
  }

  if (!active) return null;

  return (
    <section aria-labelledby="first-milk-offer-heading" className="bg-white py-8 sm:py-12">
      <Container>
        <div className="grid overflow-hidden rounded-3xl border border-[#BAE6FD] bg-gradient-to-br from-[#E0F2FE] via-white to-[#FCE7F3] md:grid-cols-[1fr_0.9fr]">
          <div className="flex flex-col items-start justify-center p-6 sm:p-9">
            <span className="rounded-full border border-[#BAE6FD] bg-white/85 px-3 py-1 text-xs font-bold tracking-wide text-[#0369A1]">
              250 ML · FIRST ORDER OFFER
            </span>
            <h2 id="first-milk-offer-heading" className="mt-4 max-w-lg text-[#141923]">
              Your first taste of freshness is on us.
            </h2>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-[#4D596B] sm:text-base">
              Get 250 ml Cow Milk free with your first paid order. Tap once and we’ll select an available supplier automatically.
            </p>
            <button type="button" onClick={() => void handleGiftClick()} disabled={saving} className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0369A1] disabled:opacity-60">
              {saving ? "Selecting your gift…" : "Add Free 250 ml Cow Milk"}
            </button>
            {message ? <p role="status" className="mt-2 text-xs text-[#9D174D]">{message}</p> : null}
            <p className="mt-2 text-xs text-[#9D174D]">
              One complimentary pack per first-time customer{remaining !== null ? ` · ${remaining} of 100 left` : " · First 100 eligible customers"}.
            </p>
          </div>
          <div className="relative min-h-56 overflow-hidden p-4 sm:min-h-72 sm:p-6">
            <div className="absolute inset-4 rounded-[2rem] bg-white/65" />
            <button
              type="button"
              onClick={() => void handleGiftClick()}
              aria-label="Add your complimentary 250 ml Cow Milk gift"
              disabled={saving}
              className="relative z-10 block h-full min-h-48 w-full cursor-pointer disabled:cursor-wait sm:min-h-60"
            >
              <Image
                src="/images/banners/Free-250ml.webp"
                alt="Choose your complimentary 250 ml first-order milk offer"
                fill
                sizes="(min-width: 768px) 45vw, 100vw"
                className="object-contain p-5 sm:p-8"
              />
            </button>
            <span className="absolute bottom-5 right-5 z-20 rounded-full bg-white px-4 py-2 text-sm font-extrabold text-[#9D174D] shadow-sm">
              250 ml FREE
            </span>
          </div>
        </div>
      </Container>
    </section>
  );
}
