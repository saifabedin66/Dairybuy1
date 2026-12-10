"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/services/admin-authorization";
import { invalidateStorefrontCaches } from "@/lib/services/storefront-cache";

export type PricingActionState = { success: boolean; message: string };
const FAILED = "The vendor rate could not be saved. Refresh the page and try again.";

function read(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function paise(form: FormData, key: string, allowZero: boolean): number | null {
  const raw = read(form, key);
  if (!/^\d+$/.test(raw)) return null;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value > 2_147_483_647 || (allowZero ? value < 0 : value <= 0)) return null;
  return value;
}

export async function setVendorPriceNowAction(
  _previous: PricingActionState,
  form: FormData,
): Promise<PricingActionState> {
  const vendorId = read(form, "vendor_id");
  const variantId = read(form, "product_variant_id");
  const milkType = read(form, "milk_type");
  const price = paise(form, "price_per_delivery_paise", false);
  const fee = 0;
  if (!vendorId || !variantId || !["cow", "buffalo", "canteen"].includes(milkType) || price === null) {
    return { success: false, message: "Select a vendor, milk SKU and valid price in paise. Delivery is free." };
  }
  if (price === null || price * 30 > 2_147_483_647) {
    return { success: false, message: "The 30-day total exceeds the supported amount." };
  }

  const context = await getAdminContext();
  if (!context.ok) {
    return {
      success: false,
      message: context.reason === "unauthenticated"
        ? "Your Admin session has expired. Sign in again."
        : "Only the verified primary Dairybuy Admin can change vendor rates.",
    };
  }

  const { data, error } = await context.supabase.rpc("set_vendor_price_now", {
    p_vendor_id: vendorId,
    p_product_variant_id: variantId,
    p_milk_type: milkType as "cow" | "buffalo" | "canteen",
    p_price_per_delivery_paise: price,
    p_delivery_fee_paise: fee,
  });
  if (error || !data) {
    console.error("[admin/pricing] Vendor price RPC rejected", { code: error?.code });
    return {
      success: false,
      message: error?.code === "42501"
        ? "Only the verified primary Admin can change vendor rates."
        : error?.code === "23514"
          ? "Vendor, SKU or active product mapping is invalid. Check the vendor setup first."
          : FAILED,
    };
  }

  revalidatePath("/admin/pricing");
  revalidatePath("/admin/vendors");
  revalidatePath("/milk");
  revalidatePath("/products");
  invalidateStorefrontCaches();
  return { success: true, message: "New rate applied now. Previous rate was retained in pricing history." };
}
