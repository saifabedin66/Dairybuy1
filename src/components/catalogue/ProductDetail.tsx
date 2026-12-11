"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Minus, Plus, ShoppingBag } from "lucide-react";
import { Container } from "@/components/brand/Container";
import { useBag } from "@/components/bag/BagContext";
import { Button, buttonClasses } from "@/components/ui/button";
import { catalogueBagKey } from "@/lib/bag";
import { deliveryFeeLabel } from "@/lib/business";
import type { CatalogueProduct } from "@/lib/catalogue";
import { fetchStorefrontCatalogue } from "@/lib/storefront-catalogue";
import { resolveProductImage } from "@/lib/product-media";

type ProductDetailProps = {
  slug: string;
  initialProducts?: CatalogueProduct[];
};

export function ProductDetail({ slug, initialProducts }: ProductDetailProps) {
  const [fetchedProducts, setFetchedProducts] = useState<
    CatalogueProduct[] | null
  >(null);
  const [loading, setLoading] = useState(initialProducts === undefined);
  const [error, setError] = useState<string | null>(null);
  const [variantId, setVariantId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const { addItem, openBag, getQuantity } = useBag();

  const products = useMemo(
    () => fetchedProducts ?? initialProducts ?? [],
    [fetchedProducts, initialProducts],
  );

  const loadCatalogue = useCallback(() => {
    setLoading(true);
    setError(null);
    fetchStorefrontCatalogue()
      .then((catalogue) => setFetchedProducts(catalogue.products))
      .catch((cause: unknown) => {
        setError(
          cause instanceof Error ? cause.message : "Unable to load this product.",
        );
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (initialProducts) return;

    let active = true;
    fetchStorefrontCatalogue()
      .then((catalogue) => {
        if (active) {
          setFetchedProducts(catalogue.products);
          setError(null);
        }
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "Unable to load this product.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialProducts, slug]);

  const product = useMemo(
    () => products.find((item) => item.slug === slug),
    [products, slug],
  );
  const isMilk =
    product?.category === "milk" || product?.category === "canteen-milk";
  const orderableVariants = useMemo(
    () =>
      product?.variants.filter(
        (variant) =>
          variant.isOrderable &&
          variant.finalPriceInr !== null &&
          variant.finalPriceInr > 0,
      ) ?? [],
    [product],
  );
  const selectedVariant =
    orderableVariants.find((variant) => variant.id === variantId) ??
    orderableVariants[0];
  const selectedBagKey = product && selectedVariant
    ? catalogueBagKey(product.id, selectedVariant.id)
    : "";
  const alreadyInBag = Boolean(selectedBagKey && getQuantity(selectedBagKey) > 0);

  if (loading) {
    return (
      <Container className="py-16">
        <p
          role="status"
          className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#4D596B]"
        >
          Loading product details…
        </p>
      </Container>
    );
  }

  if (error) {
    return (
      <Container className="py-16">
        <div
          role="alert"
          className="mx-auto max-w-xl rounded-2xl border border-[#FBCFE8] bg-[#FFF5F8] p-8 text-center"
        >
          <h1 className="text-2xl text-[#141923]">Product details unavailable</h1>
          <p className="mt-2 text-sm text-[#4D596B]">{error}</p>
          <Button variant="secondary" className="mt-5" onClick={loadCatalogue}>
            Try Again
          </Button>
        </div>
      </Container>
    );
  }

  if (!product) {
    return (
      <Container className="py-16">
        <div className="mx-auto max-w-xl rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center">
          <h1 className="text-2xl text-[#141923]">Product not found</h1>
          <p className="mt-2 text-sm text-[#4D596B]">
            This product may no longer be listed in the current Dairybuy catalogue.
          </p>
          <Link
            href="/products"
            className={buttonClasses("primary", "mt-5 no-underline")}
          >
            Back to Catalogue
          </Link>
        </div>
      </Container>
    );
  }

  return (
    <main className="db-page">
      <Container className="py-(--section-y)">
        <Link
          href="/products"
          className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-[#0284C7] no-underline hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to Catalogue</span>
        </Link>

        <div className="mt-5 grid gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="overflow-hidden rounded-3xl border border-[#E2E8F0] bg-[#F0F9FF] p-3">
            <Image
              src={resolveProductImage(product.id, product.image, selectedVariant?.id)}
              alt={product.imageAlt}
              width={1000}
              height={1000}
              priority
              className="aspect-square w-full rounded-2xl bg-white object-cover"
            />
          </div>

          <div className="flex flex-col justify-center">
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              {product.categoryLabel}
            </p>
            <h1 className="mt-2 text-balance text-[#141923]">{product.name}</h1>
            <p className="mt-3 text-base text-[#4D596B]">{product.subtitle}</p>
            {product.description ? (
              <p className="mt-3 text-sm leading-relaxed text-[#4D596B]">
                {product.description}
              </p>
            ) : null}

            {isMilk ? (
              <div className="mt-7 rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF] p-6">
                <p className="text-sm text-[#4D596B]">
                  Cow, buffalo, and canteen milk options are configured with vendor, milk type, and 500 ml to 10 L delivery quantities.
                </p>
                <Link
                  href="/milk"
                  className={buttonClasses("primary", "mt-4 no-underline")}
                >
                  <ShoppingBag className="h-4 w-4" aria-hidden="true" />
                  <span>Choose Milk Options</span>
                </Link>
              </div>
            ) : (
              <div className="mt-7 rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/65 p-5 sm:p-6">
                <h2 className="text-base font-bold text-[#141923]">
                  Choose pack size
                </h2>

                {orderableVariants.length > 0 ? (
                  <>
                    <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                      {orderableVariants.map((variant) => {
                        const selected = selectedVariant?.id === variant.id;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => setVariantId(variant.id)}
                            className={`flex min-h-12 items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left text-sm font-semibold transition-colors ${
                              selected
                                ? "border-[#0284C7] bg-white text-[#0284C7] ring-1 ring-[#0284C7]"
                                : "border-[#E2E8F0] bg-white text-[#141923] hover:border-[#0284C7]/60"
                            }`}
                          >
                            <span>{variant.size}</span>
                            <span className="tabular-nums">
                              {variant.finalPriceInr === null
                                ? "Unavailable"
                                : `₹${variant.finalPriceInr}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {selectedVariant ? (
                      <>
                        <div className="mt-5 flex items-center justify-between gap-4 border-t border-[#E2E8F0] pt-5">
                          <div>
                            <p className="text-xs text-[#4D596B]">Selected price</p>
                            <p className="text-2xl font-bold text-[#141923] tabular-nums">
                              ₹{selectedVariant.finalPriceInr}
                            </p>
                          </div>

                          <div className="inline-flex items-center gap-2.5 rounded-xl border border-[#E2E8F0] bg-white p-1">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              disabled={quantity <= 1}
                              onClick={() =>
                                setQuantity((value) => Math.max(1, value - 1))
                              }
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#141923] hover:bg-[#F0F9FF] disabled:opacity-40"
                            >
                              <Minus className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <span className="min-w-6 text-center text-sm font-bold text-[#141923] tabular-nums">
                              {quantity}
                            </span>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              disabled={quantity >= 100}
                              onClick={() =>
                                setQuantity((value) => Math.min(100, value + 1))
                              }
                              className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#141923] hover:bg-[#F0F9FF] disabled:opacity-40"
                            >
                              <Plus className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        </div>

                        <p className="mt-3 text-xs text-[#4D596B]">
                          Delivery: {deliveryFeeLabel()}. Totals are re-verified by Dairybuy at checkout.
                        </p>

                        <Button
                          className="mt-5 w-full"
                          onClick={() => {
                            if (alreadyInBag) {
                              openBag();
                              return;
                            }
                            addItem({
                              key: catalogueBagKey(product.id, selectedVariant.id),
                              kind: "catalogue",
                              productId: product.id,
                              productVariantId: selectedVariant.id,
                              name: product.name,
                              image: resolveProductImage(product.id, product.image, selectedVariant.id),
                              detail: selectedVariant.name,
                              unitPriceInr: selectedVariant.finalPriceInr,
                              quantity,
                            });
                            openBag();
                          }}
                        >
                          {alreadyInBag
                            ? "Go to Cart"
                            : `Add ${quantity} to Bag · ₹${(selectedVariant.finalPriceInr ?? 0) * quantity}`}
                        </Button>
                      </>
                    ) : null}
                  </>
                ) : (
                  <p className="mt-3 text-sm text-[#4D596B]">
                    No active, priced pack sizes are available right now.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </Container>
    </main>
  );
}
