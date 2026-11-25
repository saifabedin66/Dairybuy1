"use client";

import { useEffect, useState } from "react";
import { ProductCard } from "@/components/catalogue/ProductCard";
import { fetchStorefrontCatalogue } from "@/lib/storefront-catalogue";
import type { CatalogueProduct } from "@/lib/catalogue";

type FeaturedCatalogueProps = {
  initialProducts?: CatalogueProduct[];
  milkHref?: string;
};

export function FeaturedCatalogue({
  initialProducts,
  milkHref = "/milk",
}: FeaturedCatalogueProps) {
  const hasInitial = Boolean(initialProducts);
  const [products, setProducts] = useState<CatalogueProduct[]>(
    () =>
      initialProducts
        ? initialProducts.filter((product) => product.featured).slice(0, 8)
        : [],
  );
  const [loading, setLoading] = useState(!hasInitial);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (hasInitial) return;
    let active = true;
    fetchStorefrontCatalogue()
      .then((catalogue) => {
        if (active) {
          setProducts(
            catalogue.products.filter((product) => product.featured).slice(0, 8),
          );
        }
      })
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasInitial]);

  if (loading) {
    return (
      <p className="mt-6 text-sm text-[#4D596B]" role="status">
        Loading featured products…
      </p>
    );
  }
  if (error) {
    return (
      <p className="mt-6 text-sm text-[#4D596B]" role="status">
        Featured products are temporarily unavailable. Please browse the catalogue.
      </p>
    );
  }
  if (!products.length) {
    return (
      <p className="mt-6 text-sm text-[#4D596B]">
        No featured products are available right now.
      </p>
    );
  }

  return (
    <div className="mt-6 flex snap-x snap-mandatory scroll-smooth gap-3.5 overflow-x-auto overscroll-x-contain pb-3 sm:gap-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="region" tabIndex={0} aria-label="Featured products">
      {products.map((product, index) => (
        <div key={product.id} className="w-[58%] shrink-0 snap-start sm:w-[32%] lg:w-[24%]">
          <ProductCard product={product} priority={index < 4} milkHref={milkHref} />
        </div>
      ))}
    </div>
  );
}
