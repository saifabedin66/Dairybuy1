import { NextResponse } from "next/server";
import {
  getLocalMilkCatalogue,
  type CanteenMilkData,
} from "@/lib/services/vendor-db-service";
import { isServerSupabaseConfigured } from "@/lib/supabase/server";
import { loadStorefrontMilkCatalogue } from "@/lib/services/storefront-server";

const PUBLIC_CACHE_CONTROL = "public, s-maxage=15, must-revalidate";

function canteenPayload(canteen: CanteenMilkData) {
  return {
    success: true,
    data: {
      vendor: canteen,
      singleVendorArrangement: true,
      productType: "canteen_milk",
      pricing: canteen.pricing,
      note: "Delivery fee is included in the customer total per delivery.",
    },
  };
}

function unavailable() {
  return NextResponse.json(
    { success: false, error: "Canteen milk is currently unavailable." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

export async function GET() {
  if (!isServerSupabaseConfigured()) {
    const catalogue = getLocalMilkCatalogue();
    if (!catalogue.canteen) return unavailable();
    return NextResponse.json(canteenPayload(catalogue.canteen), {
      headers: { "Cache-Control": "no-store" },
    });
  }

  try {
    const catalogue = await loadStorefrontMilkCatalogue();
    if (!catalogue.canteen) return unavailable();

    return NextResponse.json(canteenPayload(catalogue.canteen), {
      headers: { "Cache-Control": PUBLIC_CACHE_CONTROL },
    });
  } catch (error) {
    console.error("[api/canteen] Failed to load database canteen pricing:", error);
    return NextResponse.json(
      { success: false, error: "Unable to load canteen milk right now." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
