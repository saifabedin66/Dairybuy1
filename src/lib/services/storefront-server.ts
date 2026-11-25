import { getDatabaseCatalogue } from "@/lib/services/catalogue-db-service";
import { toPublicCatalogueProduct } from "@/lib/services/catalogue-public";
import {
  getDatabaseMilkCatalogue,
  type CanteenMilkData,
} from "@/lib/services/vendor-db-service";
import { mapApiCatalogue, type StorefrontCatalogue } from "@/lib/storefront-catalogue";
import type { MilkVendor } from "@/lib/milk";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export type StorefrontHomeData = {
  catalogue: StorefrontCatalogue;
  milkVendors: MilkVendor[];
  canteenVendor: CanteenMilkData | null;
};

function requireDatabaseConfiguration() {
  if (!isServerSupabaseConfigured()) {
    throw new Error("Dairybuy catalogue is unavailable because the database connection is not configured.");
  }
}

export async function loadStorefrontCatalogueServer(): Promise<StorefrontCatalogue> {
  requireDatabaseConfiguration();
  const supabase = await createSupabaseServerClient();
  const result = await getDatabaseCatalogue(supabase, "all");
  const publicProducts = result.products.map(toPublicCatalogueProduct);
  return mapApiCatalogue({
    success: true,
    data: {
      categories: result.categories,
      products: publicProducts,
      totalCount: publicProducts.length,
    },
  });
}

export async function loadStorefrontHomeData(): Promise<StorefrontHomeData> {
  requireDatabaseConfiguration();
  const supabase = await createSupabaseServerClient();
  const [catResult, milkResult] = await Promise.all([
    getDatabaseCatalogue(supabase, "all"),
    getDatabaseMilkCatalogue(supabase),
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
