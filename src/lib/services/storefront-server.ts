import "server-only";
import { unstable_cache } from "next/cache";
import { singleFlight } from "@/lib/services/singleflight";
import {
  STOREFRONT_CATALOGUE_TAG,
  STOREFRONT_MILK_TAG,
} from "@/lib/services/storefront-cache";
import { getDatabaseCatalogue } from "@/lib/services/catalogue-db-service";
import { toPublicCatalogueProduct } from "@/lib/services/catalogue-public";
import {
  getDatabaseMilkCatalogue,
  type CanteenMilkData,
} from "@/lib/services/vendor-db-service";
import { mapApiCatalogue, type StorefrontCatalogue } from "@/lib/storefront-catalogue";
import type { MilkVendor } from "@/lib/milk";
import {
  CATALOGUE_CATEGORIES,
  CATALOGUE_PRODUCTS,
  type ProductCategory,
} from "@/lib/services/catalogue-service";
import { createSupabaseServiceRoleClient } from "@/lib/supabase/admin";
import { isServerSupabaseConfigured } from "@/lib/supabase/server";

export type StorefrontHomeData = {
  catalogue: StorefrontCatalogue;
  milkVendors: MilkVendor[];
  canteenVendor: CanteenMilkData | null;
};

const STOREFRONT_CACHE_SECONDS = 15;

/**
 * Public catalogue rows only. Never cache customer carts, addresses, orders,
 * account state, or any cookie-scoped response. Price changes become visible
 * within 15 seconds; checkout continues to revalidate authoritative prices.
 */
const getCachedCatalogue = unstable_cache(
  async (category: ProductCategory) => {
    const supabase = createSupabaseServiceRoleClient();
    return getDatabaseCatalogue(supabase, category);
  },
  ["dairybuy-public-catalogue-v1"],
  { revalidate: STOREFRONT_CACHE_SECONDS, tags: [STOREFRONT_CATALOGUE_TAG] },
);

const getCachedMilkCatalogue = unstable_cache(
  async () => {
    const supabase = createSupabaseServiceRoleClient();
    return getDatabaseMilkCatalogue(supabase);
  },
  ["dairybuy-public-milk-catalogue-v1"],
  { revalidate: STOREFRONT_CACHE_SECONDS, tags: [STOREFRONT_MILK_TAG] },
);

// Next's persistent cache handles reuse across requests. This in-process
// single-flight layer additionally coalesces a burst of simultaneous cold misses.
function loadCachedCatalogue(category: ProductCategory) {
  return singleFlight(`catalogue:${category}`, () => getCachedCatalogue(category));
}

function loadCachedMilkCatalogue() {
  return singleFlight("milk-catalogue:all", () => getCachedMilkCatalogue());
}

function requireDatabaseConfiguration() {
  if (!isServerSupabaseConfigured()) {
    throw new Error("Dairybuy catalogue is unavailable because the database connection is not configured.");
  }
  if (!process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    throw new Error("Dairybuy public catalogue cache requires server-side database configuration.");
  }
}

export async function loadPublicCatalogueByCategory(
  category: ProductCategory = "all",
) {
  requireDatabaseConfiguration();
  const result = await loadCachedCatalogue(category);
  return {
    categories: result.categories,
    products: result.products.map(toPublicCatalogueProduct),
    totalCount: result.products.length,
  };
}

export async function loadStorefrontCatalogueByCategory(
  category: ProductCategory = "all",
): Promise<StorefrontCatalogue> {
  const catalogue = await loadPublicCatalogueByCategory(category);
  return mapApiCatalogue({
    success: true,
    data: catalogue,
  });
}

export async function loadStorefrontCatalogueServer(): Promise<StorefrontCatalogue> {
  return loadStorefrontCatalogueByCategory("all");
}

export async function loadStorefrontMilkCatalogue() {
  requireDatabaseConfiguration();
  return loadCachedMilkCatalogue();
}

function buildTimeStorefrontFallback(): StorefrontHomeData {
  const products = CATALOGUE_PRODUCTS.map((product) => ({
    id: product.id,
    slug: product.slug,
    categoryId: product.categoryId,
    name: product.name,
    subtitle: product.subtitle,
    description: product.description,
    image: product.image,
    imageAlt: product.imageAlt,
    requiresVendorSelection: product.requiresVendorSelection,
    featured: product.featured,
    ...(product.breakfastBoxIncluded === undefined
      ? {}
      : { breakfastBoxIncluded: product.breakfastBoxIncluded }),
    variants: product.variants.map((variant) => ({
      id: variant.id,
      variantName: variant.variantName,
      brand: variant.brand,
      packSize: variant.packSize,
      finalPricePaise: variant.finalPricePaise,
      isOrderable: variant.isOrderable,
    })),
  }));

  return {
    catalogue: mapApiCatalogue({
      success: true,
      data: {
        categories: CATALOGUE_CATEGORIES.map(({ id, label, description }) => ({
          id,
          label,
          description,
        })),
        products,
        totalCount: products.length,
      },
    }),
    milkVendors: [],
    canteenVendor: null,
  };
}

export async function loadStorefrontHomeData(): Promise<StorefrontHomeData> {
  const hasDatabaseConfiguration =
    isServerSupabaseConfigured() && Boolean(process.env["SUPABASE_SERVICE_ROLE_KEY"]);

  // Some CI jobs intentionally build without production database secrets.
  // Use the static catalogue only for build-time prerendering; ISR refreshes
  // from the authoritative database after deployment. Runtime requests still
  // require real database credentials and never silently use static pricing.
  if (!hasDatabaseConfiguration) {
    if (process.env["NEXT_PHASE"] === "phase-production-build") {
      return buildTimeStorefrontFallback();
    }
    requireDatabaseConfiguration();
  }

  const [catResult, milkResult] = await Promise.all([
    loadCachedCatalogue("all"),
    loadCachedMilkCatalogue(),
  ]);
  const publicProducts = catResult.products.map(toPublicCatalogueProduct);
  return {
    catalogue: mapApiCatalogue({
      success: true,
      data: {
        categories: catResult.categories,
        products: publicProducts,
        totalCount: publicProducts.length,
      },
    }),
    milkVendors: milkResult.vendors,
    canteenVendor: milkResult.canteen,
  };
}
