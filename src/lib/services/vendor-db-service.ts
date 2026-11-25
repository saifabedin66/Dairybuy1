import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/lib/supabase/types";
import type { MilkOption, MilkType, MilkVendor } from "@/lib/milk";
import { CATALOGUE_PRODUCTS } from "@/lib/services/catalogue-service";
import { APPROVED_VENDORS, CONFIRMED_MILK_PRICING } from "@/lib/services/vendor-service";

type VendorRow = Pick<Tables<"vendors">, "id" | "name" | "code" | "vendor_type" | "is_approved" | "ordering_enabled">;
type VendorProductRow = Pick<Tables<"vendor_products">, "vendor_id" | "product_id" | "milk_type" | "is_active">;
type VendorPriceRow = Pick<Tables<"vendor_prices">, "vendor_id" | "product_variant_id" | "milk_type" | "price_per_delivery_paise" | "plan_7_day_paise" | "plan_30_day_paise" | "delivery_fee_paise" | "total_customer_delivery_paise" | "is_current" | "effective_to">;
type VariantRow = Pick<Tables<"product_variants">, "id" | "product_id" | "pack_size" | "unit_quantity">;

export type CanteenMilkPrice = {
  size: string;
  litres: number;
  productVariantId: string;
  milkPriceInr: number;
  deliveryFeeInr: number;
  totalPerDeliveryInr: number;
  plan7DayInr: number | null;
  plan30DayInr: number | null;
};

export type CanteenMilkData = {
  id: string;
  name: string;
  verification: "blueprint-confirmed";
  vendorChoiceShown: false;
  orderable: boolean;
  pricing: CanteenMilkPrice[];
};

type PriceInput = Pick<VendorPriceRow,
  "vendor_id" | "product_variant_id" | "milk_type" | "price_per_delivery_paise" |
  "plan_7_day_paise" | "plan_30_day_paise" | "delivery_fee_paise" |
  "total_customer_delivery_paise" | "is_current" | "effective_to"
>;

function inr(paise: number | null): number | null {
  return paise === null ? null : paise / 100;
}

function vendorSummary(vendor: VendorRow): string {
  return vendor.vendor_type === "canteen_vendor"
    ? "Separate single-vendor canteen milk arrangement."
    : "Approved Dairybuy milk vendor.";
}

export function mapMilkVendorRows(
  vendors: readonly VendorRow[],
  vendorProducts: readonly VendorProductRow[],
  prices: readonly PriceInput[],
  variants: readonly VariantRow[],
): { vendors: MilkVendor[]; canteen: CanteenMilkData | null } {
  const variantById = new Map(variants.map((variant) => [variant.id, variant]));
  const activeProductsByVendor = new Map<string, Set<MilkType>>();
  for (const row of vendorProducts) {
    if (!row.is_active) continue;
    const types = activeProductsByVendor.get(row.vendor_id) ?? new Set<MilkType>();
    types.add(row.milk_type);
    activeProductsByVendor.set(row.vendor_id, types);
  }

  const currentPrices = prices.filter((price) => price.is_current && price.effective_to === null);
  const priceRowsByVendorType = new Map<string, PriceInput[]>();
  for (const price of currentPrices) {
    const key = `${price.vendor_id}:${price.milk_type}`;
    const rows = priceRowsByVendorType.get(key) ?? [];
    rows.push(price);
    priceRowsByVendorType.set(key, rows);
  }

  const milkVendors: MilkVendor[] = [];
  let canteen: CanteenMilkData | null = null;

  for (const vendor of vendors) {
    if (!vendor.is_approved) continue;
    const activeTypes = activeProductsByVendor.get(vendor.id) ?? new Set<MilkType>();

    if (vendor.vendor_type === "canteen_vendor") {
      const rows = priceRowsByVendorType.get(`${vendor.id}:canteen`) ?? [];
      const pricing = rows.flatMap((price): CanteenMilkPrice[] => {
        const variant = variantById.get(price.product_variant_id);
        if (!variant || !vendor.ordering_enabled) return [];
        const milkPrice = inr(price.price_per_delivery_paise);
        const total = inr(price.total_customer_delivery_paise);
        if (milkPrice === null || total === null) return [];
        return [{
          size: variant.pack_size,
          litres: Number(variant.unit_quantity),
          productVariantId: variant.id,
          milkPriceInr: milkPrice,
          deliveryFeeInr: price.delivery_fee_paise / 100,
          totalPerDeliveryInr: total,
          plan7DayInr: inr(price.plan_7_day_paise),
          plan30DayInr: inr(price.plan_30_day_paise),
        }];
      }).sort((a, b) => a.litres - b.litres);

      const hasBothStandardPacks = pricing.some((item) => item.litres === 0.5) &&
        pricing.some((item) => item.litres === 1);
      canteen = {
        id: vendor.id,
        name: vendor.name,
        verification: "blueprint-confirmed",
        vendorChoiceShown: false,
        orderable: vendor.ordering_enabled && hasBothStandardPacks,
        pricing,
      };
      continue;
    }

    const verifiedOptions: MilkOption[] = [];
    const provisionalOptions: MilkOption[] = [];
    for (const milkType of ["cow", "buffalo"] as const) {
      if (!activeTypes.has(milkType)) continue;
      const rows = priceRowsByVendorType.get(`${vendor.id}:${milkType}`) ?? [];
      const byLitres = new Map<number, PriceInput>();
      for (const price of rows) {
        const variant = variantById.get(price.product_variant_id);
        if (variant) byLitres.set(Number(variant.unit_quantity), price);
      }
      const half = byLitres.get(0.5);
      const one = byLitres.get(1);
      const option: MilkOption = {
        type: milkType,
        variantId500ml: half ? half.product_variant_id : null,
        variantId1l: one ? one.product_variant_id : null,
        price500mlInr: half ? inr(half.total_customer_delivery_paise) : null,
        pricePerLitreInr: one ? inr(one.total_customer_delivery_paise) : null,
        price500mlPaise: half?.price_per_delivery_paise ?? null,
        delivery500mlPaise: half?.delivery_fee_paise ?? null,
        price1lPaise: one?.price_per_delivery_paise ?? null,
        delivery1lPaise: one?.delivery_fee_paise ?? null,
        plan7DayInr: one ? inr(one.plan_7_day_paise) : null,
        plan30DayInr: one ? inr(one.plan_30_day_paise) : null,
      };
      if (option.price500mlInr !== null && option.pricePerLitreInr !== null) {
        verifiedOptions.push(option);
      } else {
        provisionalOptions.push(option);
      }
    }

    const orderingEnabled = vendor.ordering_enabled && verifiedOptions.length > 0;
    milkVendors.push({
      id: vendor.id,
      name: vendor.name,
      summary: vendorSummary(vendor),
      verification: orderingEnabled ? "blueprint-confirmed" : "approved-pending-prices",
      mappingStatus: orderingEnabled ? "verified" : "pending-verification",
      orderingEnabled,
      ...(orderingEnabled ? {} : { pendingReason: "Pricing pending from owner" }),
      provisionalOptions,
      verifiedOptions,
    });
  }

  return { vendors: milkVendors, canteen };
}

export async function getDatabaseMilkCatalogue(
  supabase: SupabaseClient<Database>,
): Promise<{ vendors: MilkVendor[]; canteen: CanteenMilkData | null }> {
  const [vendorResult, productResult, priceResult] = await Promise.all([
    supabase.from("vendors").select("id,name,code,vendor_type,is_approved,ordering_enabled").eq("is_approved", true),
    supabase.from("vendor_products").select("vendor_id,product_id,milk_type,is_active").eq("is_active", true),
    supabase.from("vendor_prices").select("vendor_id,product_variant_id,milk_type,price_per_delivery_paise,plan_7_day_paise,plan_30_day_paise,delivery_fee_paise,total_customer_delivery_paise,is_current,effective_to").eq("is_current", true).is("effective_to", null),
  ]);

  if (vendorResult.error) throw new Error(`Unable to load vendors: ${vendorResult.error.message}`);
  if (productResult.error) throw new Error(`Unable to load vendor products: ${productResult.error.message}`);
  if (priceResult.error) throw new Error(`Unable to load vendor prices: ${priceResult.error.message}`);

  const variantIds = [...new Set((priceResult.data ?? []).map((row) => row.product_variant_id))];
  const variantResult = variantIds.length
    ? await supabase.from("product_variants").select("id,product_id,pack_size,unit_quantity").in("id", variantIds)
    : { data: [], error: null };
  if (variantResult.error) throw new Error(`Unable to load milk pack sizes: ${variantResult.error.message}`);

  return mapMilkVendorRows(
    vendorResult.data ?? [],
    productResult.data ?? [],
    priceResult.data ?? [],
    variantResult.data ?? [],
  );
}

export function getLocalMilkCatalogue(): { vendors: MilkVendor[]; canteen: CanteenMilkData | null } {
  const milkProducts = CATALOGUE_PRODUCTS.filter(
    (product) => product.productType === "standard_milk" || product.productType === "canteen_milk",
  );
  const variants: VariantRow[] = milkProducts.flatMap((product) =>
    product.variants.map((variant) => ({
      id: variant.id,
      product_id: variant.productId,
      pack_size: variant.packSize,
      unit_quantity: variant.unitQuantity,
    })),
  );
  const vendors: VendorRow[] = APPROVED_VENDORS.map((vendor) => ({
    id: vendor.id,
    name: vendor.name,
    code: vendor.code,
    vendor_type: vendor.vendorType,
    is_approved: vendor.isApproved,
    ordering_enabled: vendor.orderingEnabled,
  }));
  const vendorProducts: VendorProductRow[] = APPROVED_VENDORS.flatMap((vendor) => {
    const rows: VendorProductRow[] = [];
    if (vendor.suppliesCow) {
      rows.push({ vendor_id: vendor.id, product_id: "milk-cow", milk_type: "cow", is_active: true });
    }
    if (vendor.suppliesBuffalo) {
      rows.push({ vendor_id: vendor.id, product_id: "milk-buffalo", milk_type: "buffalo", is_active: true });
    }
    if (vendor.vendorType === "canteen_vendor") {
      rows.push({ vendor_id: vendor.id, product_id: "milk-canteen", milk_type: "canteen", is_active: true });
    }
    return rows;
  });
  const prices: PriceInput[] = CONFIRMED_MILK_PRICING.flatMap((price) => {
    const productId = price.milkType === "cow"
      ? "milk-cow"
      : price.milkType === "buffalo"
        ? "milk-buffalo"
        : "milk-canteen";
    const variant = variants.find(
      (entry) => entry.product_id === productId && entry.pack_size === price.packSize,
    );
    if (!variant) return [];
    return [{
      vendor_id: price.vendorId,
      product_variant_id: variant.id,
      milk_type: price.milkType,
      price_per_delivery_paise: price.pricePerDeliveryPaise,
      plan_7_day_paise: price.plan7DayPaise,
      plan_30_day_paise: price.plan30DayPaise,
      delivery_fee_paise: price.deliveryFeePaise,
      total_customer_delivery_paise: price.totalCustomerPerDeliveryPaise,
      is_current: true,
      effective_to: null,
    }];
  });

  return mapMilkVendorRows(vendors, vendorProducts, prices, variants);
}
