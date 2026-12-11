"use server";

import { revalidatePath } from "next/cache";
import { getAdminContext } from "@/lib/services/admin-authorization";
import { invalidateStorefrontCaches } from "@/lib/services/storefront-cache";
import type { Json } from "@/lib/supabase/types";

export type AdminMutationState = { success: boolean; message: string };

const FAILURE = "The change could not be saved. Refresh the page and try again.";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SAFE_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const VENDOR_CODE = /^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/;
const IMAGE_PATH = /^\/images\/[a-zA-Z0-9_./-]+$/;

function value(form: FormData, key: string): string {
  return String(form.get(key) ?? "").trim();
}
function checked(form: FormData, key: string): boolean {
  const raw = value(form, key).toLowerCase();
  return raw === "on" || raw === "true" || raw === "1";
}
function integer(form: FormData, key: string, min = 0, max = 2_147_483_647): number | null {
  const raw = value(form, key);
  if (!/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max ? parsed : null;
}
function optionalText(form: FormData, key: string, max: number): string | null {
  const raw = value(form, key);
  return raw ? raw.slice(0, max) : null;
}
function validImageUrl(raw: string): boolean {
  return IMAGE_PATH.test(raw) && !raw.split("/").includes("..");
}

async function audit(
  supabase: Extract<Awaited<ReturnType<typeof getAdminContext>>, { ok: true }>["supabase"],
  action: string,
  table: string,
  recordId: string | null,
  snapshot: Record<string, unknown>,
  oldSnapshot: Record<string, unknown> | null = null,
): Promise<boolean> {
  const { error } = await supabase.rpc("write_admin_audit_log", {
    p_action: action,
    p_table_name: table,
    p_record_id: recordId,
    p_old_values: oldSnapshot as unknown as Json,
    p_new_values: snapshot as unknown as Json,
  });
  return !error;
}

async function getClient() {
  const context = await getAdminContext();
  if (!context.ok) {
    return {
      client: null,
      message: context.reason === "unauthenticated"
        ? "Your Admin session has expired. Sign in again."
        : "Only the verified primary Dairybuy Admin can make this change.",
    };
  }
  return { client: context.supabase, message: "" };
}

async function finishMutation(
  supabase: Extract<Awaited<ReturnType<typeof getAdminContext>>, { ok: true }>["supabase"],
  action: string,
  table: string,
  recordId: string | null,
  snapshot: Record<string, unknown>,
  mutate: () => Promise<{ id: string | null; error: unknown | null }>,
  oldSnapshot: Record<string, unknown> | null = null,
): Promise<AdminMutationState> {
  const attemptLogged = await audit(supabase, `admin.${action}.attempt`, table, recordId, snapshot, oldSnapshot);
  if (!attemptLogged) {
    return { success: false, message: "The security audit service is unavailable. No change was made." };
  }

  const result = await mutate();
  if (result.error || !result.id) {
    await audit(supabase, `admin.${action}.failed`, table, recordId, {
      outcome: "failed",
      reason: "database_write_rejected",
    }, oldSnapshot);
    return { success: false, message: FAILURE };
  }

  const successLogged = await audit(supabase, `admin.${action}.success`, table, result.id, snapshot, oldSnapshot);
  revalidatePath("/admin/catalogue");
  revalidatePath("/admin/vendors");
  revalidatePath("/admin/pricing");
  revalidatePath("/products");
  revalidatePath("/milk");
  invalidateStorefrontCaches();

  return {
    success: true,
    message: successLogged
      ? "Saved successfully."
      : "Saved, but the final audit confirmation did not complete. The attempted change is recorded for review.",
  };
}

export async function saveCategoryAction(
  _previous: AdminMutationState,
  form: FormData,
): Promise<AdminMutationState> {
  const id = value(form, "id");
  const name = value(form, "name");
  const slug = value(form, "slug");
  const description = optionalText(form, "description", 500);
  const displayOrder = integer(form, "display_order", 0, 10_000);
  const isActive = checked(form, "is_active");
  if (!id || !SAFE_ID.test(id) || id.length > 60 || name.length < 2 || name.length > 80 ||
      !SLUG.test(slug) || slug.length > 80 || displayOrder === null) {
    return { success: false, message: "Check category ID, name, slug and display order." };
  }
  const payload = { name, slug, description, display_order: displayOrder, is_active: isActive };
  const { client, message } = await getClient();
  if (!client) return { success: false, message };
  const { data: oldRecord, error: oldError } = await client
    .from("categories").select("name,slug,description,display_order,is_active").eq("id", id).maybeSingle();
  if (oldError || !oldRecord) return { success: false, message: "The existing category could not be verified." };
  return finishMutation(client, "category.save", "categories", id, payload,
    async () => {
      const query = await client.from("categories").update(payload).eq("id", id).select("id").single();
      return { id: query.data?.id ?? null, error: query.error };
    }, oldRecord as unknown as Record<string, unknown>);
}

export async function saveProductAction(
  _previous: AdminMutationState,
  form: FormData,
): Promise<AdminMutationState> {
  const id = value(form, "id");
  const categoryId = value(form, "category_id");
  const name = value(form, "name");
  const slug = value(form, "slug");
  const productType = value(form, "product_type");
  const subtitle = optionalText(form, "subtitle", 160);
  const description = optionalText(form, "description", 2000);
  const requiresVendorSelection = checked(form, "requires_vendor_selection");
  const isActive = checked(form, "is_active");
  if (!SAFE_ID.test(id) || id.length > 80 || !SAFE_ID.test(categoryId) ||
      name.length < 2 || name.length > 120 || !SLUG.test(slug) || slug.length > 120 ||
      !["standard_milk", "canteen_milk", "grocery_dairy"].includes(productType)) {
    return { success: false, message: "Check product ID, category, name, slug and product type." };
  }
  const payload = {
    category_id: categoryId, name, slug, subtitle, description,
    product_type: productType as "standard_milk" | "canteen_milk" | "grocery_dairy",
    requires_vendor_selection: requiresVendorSelection, is_active: isActive,
  };
  const { client, message } = await getClient();
  if (!client) return { success: false, message };
  let existingRecord: Record<string, unknown> | null = null;
  if (id) {
    const { data: existing, error: existingError } = await client
      .from("products").select("category_id,name,slug,subtitle,description,product_type,requires_vendor_selection,is_active").eq("id", id).maybeSingle();
    if (existingError || !existing) return { success: false, message: "The existing product could not be verified." };
    existingRecord = existing as unknown as Record<string, unknown>;
    if (existing.product_type !== payload.product_type) {
      return { success: false, message: "Product type is immutable after creation because it changes checkout and vendor-pricing rules." };
    }
  }
  return finishMutation(client, id ? "product.save" : "product.create", "products", id || null, payload,
    async () => {
      const query = id
        ? await client.from("products").update(payload).eq("id", id).select("id").single()
        : await client.from("products").insert({ id, ...payload }).select("id").single();
      return { id: query.data?.id ?? null, error: query.error };
    }, existingRecord as unknown as Record<string, unknown> | null);
}

export async function saveVariantAction(
  _previous: AdminMutationState,
  form: FormData,
): Promise<AdminMutationState> {
  const id = value(form, "id");
  const productId = value(form, "product_id");
  const variantName = value(form, "variant_name");
  const brand = optionalText(form, "brand", 80);
  const packSize = value(form, "pack_size");
  const packUnit = value(form, "pack_unit");
  const quantityRaw = value(form, "unit_quantity");
  const unitQuantity = Number(quantityRaw);
  const isOrderable = checked(form, "is_orderable");
  if (!SAFE_ID.test(id) || id.length > 100 || !SAFE_ID.test(productId) ||
      variantName.length < 2 || variantName.length > 120 || packSize.length < 1 || packSize.length > 40 ||
      !["ml", "L", "g", "kg", "piece"].includes(packUnit) ||
      !/^\d+(?:\.\d{1,3})?$/.test(quantityRaw) || !Number.isFinite(unitQuantity) || unitQuantity <= 0) {
    return { success: false, message: "Check SKU ID, product, variant name, pack size, unit and quantity." };
  }

  const { client, message } = await getClient();
  if (!client) return { success: false, message };
  const { data: product, error: productError } = await client
    .from("products").select("product_type").eq("id", productId).maybeSingle();
  if (productError || !product) return { success: false, message: "Select an existing product." };
  let oldVariantSnapshot: Record<string, unknown> | null = null;
  if (id) {
    const { data: existingVariant, error: existingVariantError } = await client
      .from("product_variants").select("product_id,variant_name,brand,pack_size,pack_unit,unit_quantity,purchase_price_paise,sheet_delivery_component_paise,final_price_paise,is_orderable")
      .eq("id", id).maybeSingle();
    if (existingVariantError || !existingVariant) {
      return { success: false, message: "The existing SKU could not be verified." };
    }
    oldVariantSnapshot = existingVariant as unknown as Record<string, unknown>;
    if (existingVariant.product_id !== productId || existingVariant.pack_size !== packSize ||
        existingVariant.pack_unit !== packUnit || Number(existingVariant.unit_quantity) !== unitQuantity) {
      return { success: false, message: "SKU product and pack identity are immutable. Create a new SKU and deactivate the old one instead." };
    }
  }

  let purchasePrice: number | null = null;
  let deliveryComponent: number | null = null;
  let finalPrice: number | null = null;
  if (product.product_type === "grocery_dairy") {
    purchasePrice = integer(form, "purchase_price_paise", 1);
    deliveryComponent = integer(form, "sheet_delivery_component_paise", 0);
    finalPrice = integer(form, "final_price_paise", 1);
    if (purchasePrice === null || deliveryComponent === null || finalPrice === null ||
        purchasePrice + deliveryComponent !== finalPrice) {
      return { success: false, message: "For non-milk SKUs, selling price must equal purchase price + delivery component (all in paise)." };
    }
  }

  const payload = {
    product_id: productId, variant_name: variantName, brand, pack_size: packSize,
    pack_unit: packUnit, unit_quantity: unitQuantity,
    purchase_price_paise: purchasePrice,
    sheet_delivery_component_paise: deliveryComponent,
    final_price_paise: finalPrice,
    is_orderable: isOrderable,
  };
  return finishMutation(client, id ? "variant.save" : "variant.create", "product_variants", id || null, payload,
    async () => {
      const query = id
        ? await client.from("product_variants").update(payload).eq("id", id).select("id").single()
        : await client.from("product_variants").insert({ id, ...payload }).select("id").single();
      return { id: query.data?.id ?? null, error: query.error };
    }, oldVariantSnapshot);
}

export async function addProductImageAction(
  _previous: AdminMutationState,
  form: FormData,
): Promise<AdminMutationState> {
  const productId = value(form, "product_id");
  const imageUrl = value(form, "image_url");
  const altText = optionalText(form, "alt_text", 240);
  const displayOrder = integer(form, "display_order", 0, 10_000);
  if (!SAFE_ID.test(productId) || !validImageUrl(imageUrl) || imageUrl.length > 2048 || displayOrder === null) {
    return { success: false, message: "Use an existing product and a local /images/ asset path with a valid display order." };
  }
  const payload = { product_id: productId, image_url: imageUrl, alt_text: altText, display_order: displayOrder, is_primary: false };
  const { client, message } = await getClient();
  if (!client) return { success: false, message };
  return finishMutation(client, "product_image.add", "product_images", null, payload,
    async () => {
      const query = await client.from("product_images").insert(payload).select("id").single();
      return { id: query.data?.id ?? null, error: query.error };
    });
}

export async function saveVendorAction(
  _previous: AdminMutationState,
  form: FormData,
): Promise<AdminMutationState> {
  const id = value(form, "id");
  const name = value(form, "name");
  const code = value(form, "code");
  const vendorType = value(form, "vendor_type");
  const contactPerson = optionalText(form, "contact_person", 120);
  const phone = optionalText(form, "phone", 30);
  const address = optionalText(form, "address", 500);
  const isApproved = checked(form, "is_approved");
  const orderingEnabled = checked(form, "ordering_enabled");
  if (!SAFE_ID.test(id) || id.length > 80 || name.length < 2 || name.length > 120 ||
      !VENDOR_CODE.test(code) || code.length > 40 ||
      !["milk_vendor", "canteen_vendor"].includes(vendorType) ||
      (orderingEnabled && !isApproved)) {
    return { success: false, message: "Check vendor ID, code, name, type and approval state. Ordering requires approval." };
  }
  const payload = {
    name, code, vendor_type: vendorType, contact_person: contactPerson,
    phone, address, is_approved: isApproved, ordering_enabled: orderingEnabled,
  };
  const { client, message } = await getClient();
  if (!client) return { success: false, message };

  let oldVendorSnapshot: Record<string, unknown> | null = null;
  if (id) {
    const { data: existingVendor, error: existingVendorError } = await client
      .from("vendors").select("name,code,vendor_type,contact_person,phone,address,is_approved,ordering_enabled").eq("id", id).maybeSingle();
    if (existingVendorError || !existingVendor) return { success: false, message: "The existing vendor could not be verified." };
    oldVendorSnapshot = existingVendor as unknown as Record<string, unknown>;
    if (existingVendor.vendor_type !== vendorType) {
      const { count, error: countError } = await client
        .from("vendor_products").select("id", { count: "exact", head: true }).eq("vendor_id", id);
      if (countError || (count ?? 0) > 0) {
        return { success: false, message: "Vendor type is immutable after product mappings exist. Create a separate vendor record for a different arrangement." };
      }
    }
  }

  if (orderingEnabled) {
    const { data: mappings, error: mappingError } = await client
      .from("vendor_products").select("product_id,milk_type").eq("vendor_id", id).eq("is_active", true);
    if (mappingError || !mappings?.length) {
      return { success: false, message: "Add an active milk product mapping before enabling vendor ordering." };
    }
    const { data: mappingProducts, error: mappingProductsError } = await client
      .from("products").select("id,product_type").in("id", [...new Set(mappings.map((mapping) => mapping.product_id))]);
    if (mappingProductsError || !mappingProducts) {
      return { success: false, message: "Vendor product mappings could not be verified." };
    }
    const productTypeById = new Map(mappingProducts.map((product) => [product.id, product.product_type]));
    const mappingTypesValid = mappings.every((mapping) =>
      vendorType === "milk_vendor"
        ? productTypeById.get(mapping.product_id) === "standard_milk" &&
          ((mapping.product_id === "milk-cow" && mapping.milk_type === "cow") ||
           (mapping.product_id === "milk-buffalo" && mapping.milk_type === "buffalo"))
        : productTypeById.get(mapping.product_id) === "canteen_milk" &&
          mapping.product_id === "milk-canteen" && mapping.milk_type === "canteen"
    );
    if (!mappingTypesValid) {
      return { success: false, message: "Vendor type cannot be enabled with incompatible milk product mappings." };
    }
    for (const mapping of mappings) {
      const { data: variants, error: variantError } = await client
        .from("product_variants").select("id,unit_quantity").eq("product_id", mapping.product_id)
        .in("unit_quantity", [0.5, 1]).eq("is_orderable", true);
      if (variantError || !variants || variants.length < 2) {
        return { success: false, message: "This vendor mapping is missing orderable 500 ml and 1 L variants." };
      }
      const { data: rates, error: rateError } = await client
        .from("vendor_prices").select("product_variant_id").eq("vendor_id", id)
        .eq("milk_type", mapping.milk_type).eq("is_current", true).is("effective_to", null)
        .lte("effective_from", new Date().toISOString())
        .in("product_variant_id", variants.map((variant) => variant.id));
      if (rateError || new Set((rates ?? []).map((rate) => rate.product_variant_id)).size !== 2) {
        return { success: false, message: "Add current rates for both 500 ml and 1 L before enabling vendor ordering." };
      }
    }
  }

  return finishMutation(client, id ? "vendor.save" : "vendor.create", "vendors", id || null, payload,
    async () => {
      const query = id
        ? await client.from("vendors").update(payload).eq("id", id).select("id").single()
        : await client.from("vendors").insert({ id, ...payload }).select("id").single();
      return { id: query.data?.id ?? null, error: query.error };
    }, oldVendorSnapshot);
}

export async function saveVendorProductMappingAction(
  _previous: AdminMutationState,
  form: FormData,
): Promise<AdminMutationState> {
  const id = value(form, "id");
  const vendorId = value(form, "vendor_id");
  const productId = value(form, "product_id");
  const milkType = value(form, "milk_type");
  const isActive = checked(form, "is_active");
  if (!vendorId || !SAFE_ID.test(productId) || !["cow", "buffalo", "canteen"].includes(milkType)) {
    return { success: false, message: "Choose a valid vendor, product and milk type." };
  }
  const { client, message } = await getClient();
  if (!client) return { success: false, message };
  const [vendorResult, productResult] = await Promise.all([
    client.from("vendors").select("vendor_type").eq("id", vendorId).maybeSingle(),
    client.from("products").select("product_type").eq("id", productId).maybeSingle(),
  ]);
  if (vendorResult.error || productResult.error || !vendorResult.data || !productResult.data) {
    return { success: false, message: "The selected vendor or product could not be verified." };
  }
  const validPair =
    (vendorResult.data.vendor_type === "milk_vendor" &&
      productResult.data.product_type === "standard_milk" &&
      ((productId === "milk-cow" && milkType === "cow") ||
       (productId === "milk-buffalo" && milkType === "buffalo"))) ||
    (vendorResult.data.vendor_type === "canteen_vendor" &&
      productResult.data.product_type === "canteen_milk" &&
      productId === "milk-canteen" && milkType === "canteen");
  if (!validPair) return { success: false, message: "Vendor type, product type and milk type do not match." };

  const payload = { vendor_id: vendorId, product_id: productId, milk_type: milkType as "cow" | "buffalo" | "canteen", is_active: isActive };
  let oldMappingSnapshot: Record<string, unknown> | null = null;
  if (id) {
    const { data: oldMapping, error: oldMappingError } = await client
      .from("vendor_products").select("vendor_id,product_id,milk_type,is_active").eq("id", id).maybeSingle();
    if (oldMappingError || !oldMapping) return { success: false, message: "The existing vendor mapping could not be verified." };
    oldMappingSnapshot = oldMapping as unknown as Record<string, unknown>;
  }
  return finishMutation(client, id ? "vendor_product_mapping.save" : "vendor_product_mapping.create", "vendor_products", id || null, payload,
    async () => {
      const query = id
        ? await client.from("vendor_products").update(payload).eq("id", id).select("id").single()
        : await client.from("vendor_products").insert(payload).select("id").single();
      return { id: query.data?.id ?? null, error: query.error };
    }, oldMappingSnapshot);
}


export async function setPrimaryProductImageAction(
  _previous: AdminMutationState,
  form: FormData,
): Promise<AdminMutationState> {
  const imageId = value(form, "image_id");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(imageId)) {
    return { success: false, message: "Select a valid saved product image." };
  }
  const { client, message } = await getClient();
  if (!client) return { success: false, message };
  const { data, error } = await client.rpc("set_primary_product_image", { p_image_id: imageId });
  if (error || !data) {
    console.error("[admin/catalogue] Primary image RPC rejected", { code: error?.code });
    return {
      success: false,
      message: error?.code === "42501"
        ? "Only the verified primary Admin can change product images."
        : "The primary image could not be changed. Refresh and try again.",
    };
  }
  revalidatePath("/admin/catalogue");
  revalidatePath("/admin/vendors");
  revalidatePath("/admin/pricing");
  revalidatePath("/products");
  revalidatePath("/milk");
  invalidateStorefrontCaches();
  return { success: true, message: "Primary product image updated." };
}
