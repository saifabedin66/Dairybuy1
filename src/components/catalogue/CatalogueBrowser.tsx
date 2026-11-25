"use client";

import { useEffect, useMemo, useState } from "react";
import { Search, X } from "lucide-react";
import { ProductCard } from "@/components/catalogue/ProductCard";
import { Button } from "@/components/ui/button";
import {
  filterCatalogueProducts,
  type CatalogueCategoryMeta,
  type CatalogueProduct,
  type ProductCategory,
} from "@/lib/catalogue";
import { fetchStorefrontCatalogue } from "@/lib/storefront-catalogue";

type CatalogueBrowserProps = {
  initialCategory?: ProductCategory;
  initialCategories?: CatalogueCategoryMeta[];
  initialProducts?: CatalogueProduct[];
};

export function CatalogueBrowser({
  initialCategory = "all",
  initialCategories,
  initialProducts,
}: CatalogueBrowserProps) {
  const hasInitialData = Boolean(initialProducts && initialCategories);
  const [selectedCategory, setSelectedCategory] =
    useState<ProductCategory>(initialCategory);
  const [query, setQuery] = useState("");
  const [categories, setCategories] = useState<CatalogueCategoryMeta[]>(
    () =>
      initialCategories ?? [{ id: "all", label: "All Essentials" }],
  );
  const [products, setProducts] = useState<CatalogueProduct[]>(
    () => initialProducts ?? [],
  );
  const [loading, setLoading] = useState(!hasInitialData);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hasInitialData) return;
    let active = true;
    fetchStorefrontCatalogue()
      .then((catalogue) => {
        if (!active) return;
        setCategories(catalogue.categories);
        setProducts(catalogue.products);
        setError(null);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setError(cause instanceof Error ? cause.message : "Unable to load products.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [hasInitialData]);

  const filteredProducts = useMemo(
    () => filterCatalogueProducts(products, selectedCategory, query),
    [products, selectedCategory, query],
  );

  if (loading) {
    return (
      <p
        className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center text-sm text-[#4D596B]"
        role="status"
      >
        Loading the latest Dairybuy catalogue…
      </p>
    );
  }

  if (error) {
    return (
      <div
        className="rounded-2xl border border-[#FBCFE8] bg-[#FFF5F8] p-8 text-center"
        role="alert"
      >
        <h2 className="text-lg font-bold text-[#141923]">
          Catalogue temporarily unavailable
        </h2>
        <p className="mt-2 text-sm text-[#4D596B]">{error}</p>
        <Button
          variant="secondary"
          className="mt-5"
          onClick={() => window.location.reload()}
        >
          Try Again
        </Button>
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-col gap-4 rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/60 p-4 sm:p-5 lg:flex-row lg:items-center lg:justify-between">
        <div
          role="group"
          aria-label="Filter products by category"
          className="flex flex-wrap items-center gap-2"
        >
          {categories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                aria-pressed={active}
                className={`min-h-10 shrink-0 rounded-xl border px-3.5 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? "border-[#0284C7] bg-[#0284C7] text-white"
                    : "border-[#E2E8F0] bg-white text-[#141923] hover:border-[#0284C7] hover:bg-[#F0F9FF]"
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:max-w-xs">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#4D596B]"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search milk, misti doi, ghee..."
            aria-label="Search products"
            className="w-full bg-white pr-9 pl-10 text-sm"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear search query"
              className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-[#4D596B] hover:bg-[#F0F9FF] hover:text-[#141923]"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      <p className="mt-5 text-sm text-[#4D596B] tabular-nums">
        Showing {filteredProducts.length} of {products.length} products
      </p>

      {filteredProducts.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-[#E2E8F0] bg-white p-10 text-center">
          <h2 className="text-xl font-bold text-[#141923]">
            No matching products found
          </h2>
          <p className="mt-2 text-sm text-[#4D596B]">
            Try clearing your search or switching back to all confirmed dairy products.
          </p>
          <div className="mt-5">
            <Button
              variant="secondary"
              onClick={() => {
                setSelectedCategory("all");
                setQuery("");
              }}
            >
              Reset Filters
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">
          {filteredProducts.map((product, index) => (
            <ProductCard key={product.id} product={product} priority={index < 4} />
          ))}
        </div>
      )}
    </div>
  );
}
