"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { useBag } from "@/components/bag/BagContext";
import { catalogueBagKey } from "@/lib/bag";
import type { CatalogueProduct } from "@/lib/catalogue";
import { resolveProductImage } from "@/lib/product-media";

type ProductCardProps = {
  product: CatalogueProduct;
  priority?: boolean;
  milkHref?: string;
};

export function ProductCard({
  product,
  priority = false,
  milkHref = "/milk",
}: ProductCardProps) {
  const { addItem, openBag, getQuantity } = useBag();
  const isMilk = product.category === "milk" || product.category === "canteen-milk";
  const milkTypeQuery = product.name.toLowerCase().includes("buffalo")
    ? "buffalo"
    : product.name.toLowerCase().includes("cow")
      ? "cow"
      : "all";
  const href = isMilk ? `${milkHref}?type=${milkTypeQuery}` : `/products/${product.slug}`;

  const orderableVariants = useMemo(
    () =>
      product.variants.filter(
        (variant) =>
          variant.isOrderable &&
          variant.finalPriceInr !== null &&
          variant.finalPriceInr > 0,
      ),
    [product.variants],
  );

  const [selectedVariantId, setSelectedVariantId] = useState<string>(
    () => orderableVariants[0]?.id ?? "",
  );

  const selectedVariant = useMemo(() => {
    if (!orderableVariants.length) return null;
    return (
      orderableVariants.find((variant) => variant.id === selectedVariantId) ??
      orderableVariants[0] ??
      null
    );
  }, [orderableVariants, selectedVariantId]);

  const cardImage = resolveProductImage(product.id, product.image, selectedVariant?.id);
  const selectedBagKey = selectedVariant
    ? catalogueBagKey(product.id, selectedVariant.id)
    : "";
  const alreadyInBag = Boolean(selectedBagKey && getQuantity(selectedBagKey) > 0);

  function handleDirectAdd() {
    if (isMilk || !selectedVariant || selectedVariant.finalPriceInr === null) return;
    addItem({
      key: catalogueBagKey(product.id, selectedVariant.id),
      kind: "catalogue",
      productId: product.id,
      productVariantId: selectedVariant.id,
      name: product.name,
      image: cardImage,
      detail: selectedVariant.name,
      unitPriceInr: selectedVariant.finalPriceInr,
      quantity: 1,
    });
    openBag();
  }

  const displayedPrice = isMilk
    ? product.priceInr !== null
      ? `From ₹${product.priceInr}`
      : "Choose vendor"
    : selectedVariant?.finalPriceInr != null
      ? `₹${selectedVariant.finalPriceInr}`
      : product.priceInr !== null
        ? `From ₹${product.priceInr}`
        : "Unavailable";

  const availabilityLabel = isMilk
    ? product.requiresVendorSelection
      ? "500 ml – 10 L"
      : "Single vendor · In stock"
    : selectedVariant
      ? "In stock"
      : "Unavailable";

  return (
    <article className="group flex min-w-0 flex-col rounded-2xl border border-[#E2E8F0] bg-white p-3 transition-all duration-150 hover:border-[#0284C7] hover:shadow-soft sm:p-4">
      <Link
        href={href}
        aria-label={`View ${product.name}`}
        className="block overflow-hidden rounded-xl bg-[#F0F9FF] p-1"
      >
        <Image
          src={cardImage}
          alt={product.imageAlt}
          width={816}
          height={816}
          sizes="(min-width: 1280px) 260px, (min-width: 768px) 33vw, 48vw"
          priority={priority}
          className="aspect-square h-full w-full rounded-lg object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </Link>

      <div className="flex flex-1 flex-col pt-3">
        <div className="flex items-center justify-between gap-2 text-[0.68rem] font-semibold">
          <span className="truncate tracking-wider text-[#0284C7] uppercase">
            {product.categoryLabel}
          </span>
          <span
            className={`shrink-0 whitespace-nowrap ${
              availabilityLabel.includes("Unavailable")
                ? "text-[#9D174D]"
                : "text-[#0F5132]"
            }`}
          >
            {availabilityLabel}
          </span>
        </div>

        <h3 className="mt-1 font-heading text-sm font-bold leading-snug text-[#141923] sm:text-base">
          <Link href={href} className="text-inherit no-underline hover:text-[#0284C7]">
            {product.name}
          </Link>
        </h3>

        {isMilk ? (
          <p className="mt-1.5 flex-1 text-xs leading-relaxed text-[#4D596B]">
            {product.variants.map((variant) => variant.size).join(" · ")}
          </p>
        ) : product.variants.length > 1 && orderableVariants.length > 0 ? (
          <div
            className="mt-2 flex flex-wrap gap-1.5"
            role="group"
            aria-label={`Pack sizes for ${product.name}`}
          >
            {orderableVariants.map((variant) => {
              const isSelected = selectedVariant?.id === variant.id;
              return (
                <button
                  key={variant.id}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedVariantId(variant.id)}
                  className={`min-h-11 rounded-lg border px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors ${
                    isSelected
                      ? "border-[#0284C7] bg-[#F0F9FF] text-[#0284C7]"
                      : "border-[#E2E8F0] bg-white text-[#4D596B] hover:border-[#0284C7]/60 hover:text-[#141923]"
                  }`}
                >
                  {variant.size}
                </button>
              );
            })}
          </div>
        ) : selectedVariant ? (
          <p className="mt-1.5 flex-1 text-xs font-medium text-[#4D596B]">
            {selectedVariant.size}
          </p>
        ) : (
          <p className="mt-1.5 flex-1 text-xs text-[#4D596B]">{product.subtitle}</p>
        )}

        <div className="mt-3 flex items-baseline justify-between gap-2 pt-1">
          <p className="text-base font-bold text-[#141923] tabular-nums sm:text-lg">
            {displayedPrice}
          </p>
        </div>

        {!isMilk && selectedVariant ? (
          <button
            type="button"
            onClick={alreadyInBag ? openBag : handleDirectAdd}
            className="mt-2.5 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-[#0284C7] px-3 py-2 text-xs font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#0369A1] sm:text-sm"
          >
            {alreadyInBag ? (
              <span>Go to Cart</span>
            ) : (
              <>
                <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Add to Bag</span>
              </>
            )}
          </button>
        ) : (
          <Link
            href={href}
            className="mt-2.5 inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs font-semibold text-[#0284C7] whitespace-nowrap no-underline transition-colors hover:bg-[#0284C7] hover:text-white sm:text-sm"
          >
            <span>{isMilk ? "Select Quantity" : "View Options"}</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        )}
      </div>
    </article>
  );
}
