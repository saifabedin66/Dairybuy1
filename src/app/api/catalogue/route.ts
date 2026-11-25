import { NextResponse } from "next/server";
import { type ProductCategory } from "@/lib/services/catalogue-service";
import { loadStorefrontCatalogueByCategory } from "@/lib/services/storefront-server";
import { toPublicCatalogueProduct } from "@/lib/services/catalogue-public";

const VALID_CATEGORIES = new Set<ProductCategory>([
  "all", "milk", "canteen-milk", "ghee", "butter", "cheese", "doi", "sweets",
]);

const PUBLIC_CACHE_CONTROL = "public, s-maxage=15, stale-while-revalidate=60";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedCategory = searchParams.get("category") || "all";
  const category = VALID_CATEGORIES.has(requestedCategory as ProductCategory)
    ? (requestedCategory as ProductCategory)
    : "all";

  try {
    const catalogue = await loadStorefrontCatalogueByCategory(category);
    const publicProducts = catalogue.products.map(toPublicCatalogueProduct);
    return NextResponse.json({
      success: true,
      data: {
        categories: catalogue.categories,
        products: publicProducts,
        totalCount: publicProducts.length,
      },
    }, { headers: { "Cache-Control": PUBLIC_CACHE_CONTROL } });
  } catch (error) {
    console.error("[api/catalogue] Failed to load database catalogue:", error);
    return NextResponse.json(
      { success: false, error: "Unable to load catalogue right now." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
