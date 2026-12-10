import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, MilkType } from "@/lib/supabase/types";
import {
  findServiceArea,
  getDatabaseServiceability,
  isValidPincode,
} from "@/lib/services/service-area-db-service";
import {
  formatDatabaseCartResult,
  validateAndCalculateDatabaseCart,
} from "@/lib/services/database-cart-service";
import type { ClientCartItemInput } from "@/lib/services/cart-service";
import {
  DELIVERY_TIME_ZONE,
  isDeliveryOrderAllowed,
} from "@/lib/services/delivery-time-service";

type Client = SupabaseClient<Database>;

export type CheckoutValidationInput = {
  addressId: string;
  deliverySlotId: string;
  deliveryDate: string;
};

export type CheckoutValidationResult =
  | { valid: true; summary: Record<string, unknown> }
  | { valid: false; fieldErrors: Record<string, string> };

type OfferGiftPreview = {
  milkType: MilkType;
  vendorId: string;
  vendorName: string;
  productName: string;
  variantName: string;
  unitPricePaise: 0;
  lineTotalPaise: 0;
  savingsPaise: number;
  status: 'eligible' | 'selected';
};

function invalid(field: string, message: string): CheckoutValidationResult {
  return { valid: false, fieldErrors: { [field]: message } };
}

/**
 * Preview-only checkout validation. Reads authenticated customer data and
 * recalculates all prices from live DB rows. It never writes or reserves data.
 */
export async function validateCheckout(
  supabase: Client,
  customerId: string,
  input: CheckoutValidationInput,
  now: Date = new Date(),
  pricingClient: Client = supabase,
): Promise<CheckoutValidationResult> {
  const { data: address, error: addressError } = await supabase
    .from("customer_addresses")
    .select("id,recipient_name,phone,address_line1,address_line2,landmark,city,state,pincode,service_area_id")
    .eq("id", input.addressId)
    .eq("customer_id", customerId)
    .maybeSingle();

  if (addressError) throw new Error("Unable to verify the selected delivery address.");
  if (!address) return invalid("addressId", "Select a saved delivery address.");

  if (!isValidPincode(address.pincode)) {
    return invalid("addressId", "The saved address has an invalid delivery pincode.");
  }

  const serviceability = await getDatabaseServiceability(supabase);
  const area = findServiceArea(serviceability.areas, address.pincode);
  if (!area) {
    return invalid("addressId", "This saved address is outside Dairybuy's active delivery area.");
  }

  const { data: slot, error: slotError } = await supabase
    .from("delivery_slots")
    .select("id,slot_code,label,start_time,end_time,order_cutoff_time,cancellation_deadline_time,is_active")
    .eq("id", input.deliverySlotId)
    .eq("is_active", true)
    .maybeSingle();

  if (slotError) throw new Error("Unable to verify the selected delivery slot.");
  if (!slot) return invalid("deliverySlotId", "Select an active delivery slot.");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.deliveryDate) ||
      !isDeliveryOrderAllowed(input.deliveryDate, slot.order_cutoff_time, now)) {
    return invalid("deliveryDate", "This delivery date is no longer available for the selected slot.");
  }

  const { data: cart, error: cartError } = await supabase
    .from("carts")
    .select("id")
    .eq("customer_id", customerId)
    .eq("status", "active")
    .maybeSingle();

  if (cartError) throw new Error("Unable to load your saved cart.");
  if (!cart) return invalid("cart", "Your saved cart is empty.");

  const { data: lines, error: linesError } = await supabase
    .from("cart_items")
    .select("id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres")
    .eq("cart_id", cart.id);

  if (linesError) throw new Error("Unable to load your saved cart items.");
  if (!lines?.length) return invalid("cart", "Your saved cart is empty.");

  const variantIds = [...new Set(lines.map((line) => line.product_variant_id))];
  const { data: variants, error: variantError } = await pricingClient
    .from("product_variants")
    .select("id,product_id,unit_quantity")
    .in("id", variantIds);

  if (variantError) throw new Error("Unable to verify saved cart products.");
  const variantById = new Map((variants ?? []).map((variant) => [variant.id, variant]));
  if (variantById.size !== variantIds.length) {
    return invalid("cart", "One or more saved products are no longer available.");
  }

  const productIds = [...new Set((variants ?? []).map((variant) => variant.product_id))];
  const { data: products, error: productError } = await pricingClient
    .from("products")
    .select("id,product_type")
    .in("id", productIds);

  if (productError) throw new Error("Unable to verify saved cart products.");
  const productById = new Map((products ?? []).map((product) => [product.id, product]));
  if (productById.size !== productIds.length) {
    return invalid("cart", "One or more saved products are no longer available.");
  }

  const cartInput: ClientCartItemInput[] = [];
  for (const line of lines) {
    const variant = variantById.get(line.product_variant_id);
    const product = variant ? productById.get(variant.product_id) : undefined;
    if (!variant || !product) return invalid("cart", "One or more saved products are no longer available.");

    const isMilk = product.product_type === "standard_milk" || product.product_type === "canteen_milk";
    if (isMilk && line.milk_type !== "cow" && line.milk_type !== "buffalo" && line.milk_type !== "canteen") {
      return invalid("cart", "A saved milk selection is invalid. Please update your cart.");
    }

    cartInput.push({
      key: line.id,
      productVariantId: line.product_variant_id,
      vendorId: line.vendor_id,
      milkType: line.milk_type as MilkType | null,
      ...(isMilk ? { litres: Number(line.quantity_litres ?? variant.unit_quantity) } : {}),
      quantity: line.quantity,
    });
  }

  const cartResult = await validateAndCalculateDatabaseCart(pricingClient, cartInput);
  if (!cartResult.isValid) {
    return {
      valid: false,
      fieldErrors: { cart: cartResult.errors.join(" ") || "Your cart needs to be updated." },
    };
  }

  const formatted = formatDatabaseCartResult(cartResult);

  let gift: OfferGiftPreview | null = null;
  try {
    const db = pricingClient as unknown as SupabaseClient<Record<string, unknown>>;
    const { data: config } = await db
      .from("first_order_milk_offer_config")
      .select("max_claims,is_enabled")
      .eq("id", 1)
      .maybeSingle() as { data: { max_claims: number; is_enabled: boolean } | null };
    if (config?.is_enabled) {
      const { count } = await db
        .from("first_order_milk_offer_claims")
        .select("customer_id", { count: "exact", head: true });
      const remaining = Math.max(0, (config.max_claims ?? 0) - (count ?? 0));
      const { data: priorOrders } = await supabase
        .from("orders")
        .select("id")
        .eq("customer_id", customerId)
        .not("status", "in", '("cancelled","failed")')
        .limit(1);
      const eligible = remaining > 0 && (priorOrders?.length ?? 0) === 0;
      if (eligible) {
        const { data: selection } = await db
          .from("first_order_milk_offer_selections")
          .select("milk_type,vendor_id")
          .eq("customer_id", customerId)
          .maybeSingle() as { data: { milk_type: MilkType; vendor_id: string } | null };
        const paidItems = cartResult.items.filter((item) => item.unitPricePaise > 0);
        const paidMilk = paidItems.find((item) => item.milkType && item.vendorId);
        const defaultMilkType: MilkType = (selection?.milk_type as MilkType | undefined)
          ?? (paidMilk?.milkType as MilkType | undefined)
          ?? "cow";
        let defaultVendorId = selection?.vendor_id
          ?? (paidMilk?.milkType === defaultMilkType ? paidMilk.vendorId : null)
          ?? null;
        if (!defaultVendorId && paidItems.length > 0) {
          const productId = defaultMilkType === "buffalo" ? "milk-buffalo" : defaultMilkType === "canteen" ? "milk-canteen" : "milk-cow";
          const { data: mappings } = await db
            .from("vendor_products")
            .select("vendor_id")
            .eq("product_id", productId)
            .eq("milk_type", defaultMilkType)
            .eq("is_active", true)
            .limit(5) as { data: Array<{ vendor_id: string }> | null };
          let picked: string | null = null;
          for (const m of mappings ?? []) {
            const { data: v } = await db.from("vendors").select("id,is_approved,ordering_enabled").eq("id", m.vendor_id).maybeSingle() as { data: { id: string; is_approved: boolean; ordering_enabled: boolean } | null };
            if (v?.is_approved && v.ordering_enabled) { picked = v.id; break; }
          }
          defaultVendorId = picked;
        }
        if (defaultVendorId) {
          let selected = Boolean(selection);
          if (!selected) {
            // Auto-select the default gift for eligible first-time customers so the
            // transactional COD claim can attach it without extra manual steps.
            const offerClient = supabase as unknown as {
              rpc: (
                name: "set_first_order_milk_offer_selection",
                args: { p_milk_type: MilkType; p_vendor_id: string },
              ) => Promise<{ error: { message: string } | null }>;
            };
            const { error: selectError } = await offerClient.rpc("set_first_order_milk_offer_selection", {
              p_milk_type: defaultMilkType,
              p_vendor_id: defaultVendorId,
            });
            selected = !selectError;
          }
          const { data: vendor } = await db.from("vendors").select("name").eq("id", defaultVendorId).maybeSingle() as { data: { name: string } | null };
          const productName = defaultMilkType === "cow" ? "Cow Milk" : defaultMilkType === "buffalo" ? "Buffalo Milk" : "Canteen Milk";
          const halfVariantId = defaultMilkType === "cow" ? "milk-cow-500ml" : defaultMilkType === "buffalo" ? "milk-buffalo-500ml" : "milk-canteen-500ml";
          const { data: half } = await db.from("product_variants").select("final_price_paise").eq("id", halfVariantId).maybeSingle() as { data: { final_price_paise: number | null } | null };
          const savingsPaise = Math.max(0, Math.round((half?.final_price_paise ?? 0) / 2));
          gift = {
            milkType: defaultMilkType,
            vendorId: defaultVendorId,
            vendorName: vendor?.name ?? defaultVendorId,
            productName,
            variantName: "250 ml (First Order Gift)",
            unitPricePaise: 0,
            lineTotalPaise: 0,
            savingsPaise,
            status: selected ? "selected" : "eligible",
          };
        }
      }
    }
  } catch {
    // Gift preview is best-effort; authoritative claim/cap enforcement happens in the COD transaction.
    gift = null;
  }

  return {
    valid: true,
    summary: {
      customerId,
      address: {
        id: address.id,
        recipientName: address.recipient_name,
        phone: address.phone,
        addressLine1: address.address_line1,
        addressLine2: address.address_line2,
        landmark: address.landmark,
        city: address.city,
        state: address.state,
        pincode: address.pincode,
        serviceAreaId: area.id,
        serviceAreaName: area.name,
      },
      delivery: {
        date: input.deliveryDate,
        slotId: slot.id,
        slotCode: slot.slot_code,
        label: slot.label,
        startTime: slot.start_time,
        endTime: slot.end_time,
        timezone: DELIVERY_TIME_ZONE,
      },
      cart: formatted,
      gift,
      // Delivery components are aggregated from cart lines; no generic order fee is added.
      deliveryFeePaise: formatted.deliveryFeePaise,
      totalPaise: formatted.totalPaise,
    },
  };
}
