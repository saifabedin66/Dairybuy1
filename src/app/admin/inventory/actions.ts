"use server";

import { revalidatePath } from "next/cache";
import { isAdminOrOwner } from "@/lib/services/auth-service";
import {
  isValidIdempotencyKey,
  isValidInventoryId,
  parseAdjustmentQuantity,
  parseReceiptQuantity,
  parseRupeesToPaise,
  type InventoryAdjustmentType,
} from "@/lib/services/admin-inventory";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import type { Json } from "@/lib/supabase/types";

export type InventoryActionState = {
  success: boolean;
  message: string;
};

const FAILED = "Inventory could not be updated. Refresh the page and try again.";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function getAuthorizedInventoryClient() {
  if (!isServerSupabaseConfigured()) {
    return { client: null, message: "Database service is not configured." };
  }

  const client = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await client.auth.getUser();

  if (authError || !user) {
    return { client: null, message: "Your session has expired. Sign in again." };
  }

  const { data: roles, error: roleError } = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);

  if (roleError || !(roles ?? []).some((entry) => isAdminOrOwner(entry.role))) {
    return {
      client: null,
      message: "Only the primary Dairybuy Admin can manage physical inventory.",
    };
  }

  return { client, message: "" };
}

export async function receiveInventoryStockAction(
  _previousState: InventoryActionState,
  formData: FormData,
): Promise<InventoryActionState> {
  const vendorId = String(formData.get("vendorId") ?? "").trim();
  const serviceAreaId = String(formData.get("serviceAreaId") ?? "").trim();
  const vendorReference = String(formData.get("vendorReference") ?? "").trim();
  const notes = String(formData.get("notes") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "").trim();
  const variantIds = formData.getAll("variantId").map((value) => String(value).trim());
  const quantities = formData.getAll("quantity").map((value) => String(value).trim());
  const costs = formData.getAll("unitCostRupees").map((value) => String(value).trim());

  if (!vendorId || !UUID_PATTERN.test(serviceAreaId) || !isValidIdempotencyKey(idempotencyKey)) {
    return { success: false, message: "Choose a vendor and service area, then retry." };
  }
  if (vendorReference.length > 120 || notes.length > 500) {
    return { success: false, message: "Vendor reference or notes exceed the allowed length." };
  }
  if (
    variantIds.length < 1 ||
    variantIds.length > 100 ||
    quantities.length !== variantIds.length ||
    costs.length !== variantIds.length ||
    variantIds.some((id) => !id) ||
    new Set(variantIds).size !== variantIds.length
  ) {
    return { success: false, message: "Add 1–100 unique product lines with valid quantities and costs." };
  }

  const items: Array<{ product_variant_id: string; quantity: number; unit_cost_paise: number }> = [];
  for (let index = 0; index < variantIds.length; index += 1) {
    const productVariantId = variantIds[index] ?? "";
    const quantity = parseReceiptQuantity(quantities[index] ?? "");
    const unitCostPaise = parseRupeesToPaise(costs[index] ?? "");
    if (!productVariantId || quantity === null || unitCostPaise === null) {
      return { success: false, message: "Check each SKU quantity and unit cost. Quantity must be positive; cost may be ₹0.00 or higher." };
    }
    items.push({
      product_variant_id: productVariantId,
      quantity,
      unit_cost_paise: unitCostPaise,
    });
  }

  const { client, message } = await getAuthorizedInventoryClient();
  if (!client) return { success: false, message };

  // Only active, orderable non-milk catalogue SKUs are physically stocked.
  // Milk is centrally supplied and is deliberately excluded from this ledger.
  const { data: variants, error: variantsError } = await client
    .from("product_variants")
    .select("id,product_id,is_orderable")
    .in("id", variantIds);
  if (variantsError || (variants ?? []).length !== variantIds.length) {
    return { success: false, message: "One or more selected product SKUs are unavailable." };
  }

  const productIds = [...new Set((variants ?? []).map((variant) => variant.product_id))];
  const { data: products, error: productsError } = await client
    .from("products")
    .select("id,product_type,is_active")
    .in("id", productIds);
  const productById = new Map((products ?? []).map((product) => [product.id, product]));
  if (
    productsError ||
    (variants ?? []).some((variant) => {
      const product = productById.get(variant.product_id);
      return !variant.is_orderable || !product?.is_active || product.product_type !== "grocery_dairy";
    })
  ) {
    return {
      success: false,
      message: "Physical inventory receipts are restricted to active, orderable non-milk dairy products.",
    };
  }

  const { data, error } = await client.rpc("receive_inventory_stock", {
    p_vendor_id: vendorId,
    p_service_area_id: serviceAreaId,
    p_vendor_reference: vendorReference,
    p_notes: notes,
    p_items: items as unknown as Json,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    if (error.code === "42501") {
      return { success: false, message: "The database rejected this inventory receipt." };
    }
    if (error.code === "23514" || error.code === "22023" || error.code === "23503") {
      return { success: false, message: error.message };
    }
    if (error.code === "23505") {
      return { success: false, message: "This receipt request was already used. Refresh before retrying." };
    }
    return { success: false, message: FAILED };
  }

  const receipt = data?.[0];
  if (!receipt?.receipt_id || !receipt.receipt_number) {
    return { success: false, message: "The database did not confirm the stock receipt." };
  }

  revalidatePath("/admin/inventory");
  revalidatePath("/admin");
  return {
    success: true,
    message: receipt.was_replayed
      ? "This receipt was already recorded. No duplicate stock was added."
      : `Receipt ${receipt.receipt_number} recorded: ${receipt.total_units} units, total cost ${(receipt.total_cost_paise / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" })}.`,
  };
}

export async function adjustInventoryStockAction(
  _previousState: InventoryActionState,
  formData: FormData,
): Promise<InventoryActionState> {
  const inventoryId = String(formData.get("inventoryId") ?? "").trim();
  const adjustmentType = String(formData.get("adjustmentType") ?? "") as InventoryAdjustmentType;
  const quantityText = String(formData.get("quantity") ?? "").trim();
  const reason = String(formData.get("reason") ?? "").trim();
  const evidenceReference = String(formData.get("evidenceReference") ?? "").trim();
  const idempotencyKey = String(formData.get("idempotencyKey") ?? "").trim();

  if (
    !isValidInventoryId(inventoryId) ||
    !["spoilage", "damage", "stocktake_adjustment"].includes(adjustmentType) ||
    !isValidIdempotencyKey(idempotencyKey)
  ) {
    return { success: false, message: "Choose a valid inventory row and adjustment type." };
  }
  const quantity = parseAdjustmentQuantity(adjustmentType, quantityText);
  if (quantity === null) {
    return {
      success: false,
      message: adjustmentType === "stocktake_adjustment"
        ? "Enter a non-zero signed stocktake difference."
        : "Enter a positive whole-unit quantity for spoilage or damage.",
    };
  }
  if (reason.length < 5 || reason.length > 500 || evidenceReference.length > 200) {
    return { success: false, message: "Enter a reason of 5–500 characters and an evidence reference of up to 200 characters." };
  }

  const { client, message } = await getAuthorizedInventoryClient();
  if (!client) return { success: false, message };

  // Validate the submitted inventory row server-side; never trust the form's
  // dropdown to enforce the rule that physical stock excludes milk products.
  const { data: inventoryRow, error: inventoryError } = await client
    .from("inventory")
    .select("product_variant_id")
    .eq("id", inventoryId)
    .maybeSingle();
  if (inventoryError || !inventoryRow) {
    return { success: false, message: "The selected inventory row is unavailable." };
  }

  const { data: variant, error: variantError } = await client
    .from("product_variants")
    .select("product_id")
    .eq("id", inventoryRow.product_variant_id)
    .maybeSingle();
  if (variantError || !variant) {
    return { success: false, message: "The selected product SKU is unavailable." };
  }

  const { data: product, error: productError } = await client
    .from("products")
    .select("product_type")
    .eq("id", variant.product_id)
    .maybeSingle();
  if (productError || product?.product_type !== "grocery_dairy") {
    return {
      success: false,
      message: "Physical stock adjustments are restricted to non-milk dairy products.",
    };
  }

  const { data, error } = await client.rpc("adjust_inventory_stock", {
    p_inventory_id: inventoryId,
    p_adjustment_type: adjustmentType,
    p_quantity: quantity,
    p_reason: reason,
    p_evidence_reference: evidenceReference,
    p_idempotency_key: idempotencyKey,
  });

  if (error) {
    if (error.code === "42501") {
      return { success: false, message: "The database rejected this stock adjustment." };
    }
    if (["22023", "23514", "P0002", "23505"].includes(error.code ?? "")) {
      return { success: false, message: error.message };
    }
    return { success: false, message: FAILED };
  }

  const adjustment = data?.[0];
  if (!adjustment?.adjustment_id || !adjustment.adjustment_number) {
    return { success: false, message: "The database did not confirm the stock adjustment." };
  }

  revalidatePath("/admin/inventory");
  revalidatePath("/admin");
  return {
    success: true,
    message: adjustment.was_replayed
      ? "This adjustment was already recorded. No duplicate stock change was applied."
      : `Adjustment ${adjustment.adjustment_number} recorded. Available stock is now ${adjustment.available_stock} units.`,
  };
}
