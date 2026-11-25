import { NextResponse } from "next/server";
import { loadStorefrontMilkCatalogue } from "@/lib/services/storefront-server";

const PUBLIC_CACHE_CONTROL = "public, s-maxage=15, stale-while-revalidate=60";

export async function GET() {
  try {
    const catalogue = await loadStorefrontMilkCatalogue();
    return NextResponse.json({
      success: true,
      data: {
        vendors: catalogue.vendors,
        count: catalogue.vendors.length,
      },
    }, { headers: { "Cache-Control": PUBLIC_CACHE_CONTROL } });
  } catch (error) {
    console.error("[api/vendors/milk] Failed to load database vendors:", error);
    return NextResponse.json(
      { success: false, error: "Unable to load milk vendors right now." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
