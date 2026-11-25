/**
 * Dairybuy authoritative pricing helpers.
 * All amounts are integer paise. Product values scale with quantity; delivery
 * Current customer-facing prices are final per-item/per-delivery amounts;
 * the additional delivery component remains zero for the active price sheet.
 */

export const PAISE_PER_RUPEE = 100;
export const DELIVERY_FEE_PAISE = 0;
export const SUBSCRIPTION_30_DAY_DISCOUNT_PAISE = 6000;
export const MIN_MILK_LITRES = 0.5;
export const MAX_MILK_LITRES = 10;
export const MILK_QUANTITY_STEP_LITRES = 0.5;

export function paiseToRupees(paise: number): number {
  return Number((paise / PAISE_PER_RUPEE).toFixed(2));
}

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * PAISE_PER_RUPEE);
}

export function formatPaise(paise: number): string {
  const rupees = paiseToRupees(paise);
  return Number.isInteger(rupees) ? `₹${rupees}` : `₹${rupees.toFixed(2)}`;
}

export type MilkPlanPricing = {
  pricePerDeliveryPaise: number;
  plan7DayPaise: number;
  plan30DayPaise: number;
  deliveryFeePaise: number;
  totalPerDeliveryPaise: number;
};

export function validateProductPriceComponents(
  purchasePaise: number,
  componentPaise: number,
  finalPaise: number,
): boolean {
  return purchasePaise + componentPaise === finalPaise;
}

export function isSupportedMilkLitres(litres: number): boolean {
  return Number.isFinite(litres) &&
    litres >= MIN_MILK_LITRES &&
    litres <= MAX_MILK_LITRES &&
    Number.isInteger(litres * 2);
}

export type DeliveryPriceBreakdown = {
  productAmountPaise: number;
  deliveryFeePaise: number;
  totalPaise: number;
};

/** Calculates a milk selection; its delivery component is eligible for the order-level maximum. */
export function calculateMilkDeliveryBreakdownPaise(input: {
  litres: number;
  price500mlPaise: number;
  delivery500mlPaise: number;
  price1lPaise: number;
  delivery1lPaise: number;
}): DeliveryPriceBreakdown | null {
  const { litres, price500mlPaise, delivery500mlPaise, price1lPaise, delivery1lPaise } = input;
  if (!isSupportedMilkLitres(litres)) return null;
  if ([price500mlPaise, delivery500mlPaise, price1lPaise, delivery1lPaise]
    .some((value) => !Number.isSafeInteger(value) || value < 0)) return null;
  const wholeLitres = Math.floor(litres);
  const halfLitreRemainder = litres - wholeLitres === 0.5;
  const productAmountPaise = litres === 0.5
    ? price500mlPaise
    : wholeLitres * price1lPaise + (halfLitreRemainder ? price500mlPaise : 0);
  const deliveryFeePaise = litres === 0.5 ? delivery500mlPaise : delivery1lPaise;
  return { productAmountPaise, deliveryFeePaise, totalPaise: productAmountPaise + deliveryFeePaise };
}

export function calculateMilkDeliveryPricePaise(input: Parameters<typeof calculateMilkDeliveryBreakdownPaise>[0]): number | null {
  return calculateMilkDeliveryBreakdownPaise(input)?.totalPaise ?? null;
}

/** Charges only the highest non-negative line delivery component once per order. */
export function calculateOrderTotals(
  items: readonly { unitPricePaise: number; quantity: number; deliveryFeePaise?: number }[],
): { subtotalPaise: number; deliveryFeePaise: number; totalPaise: number } {
  const subtotalPaise = items.reduce((sum, item) => sum + item.unitPricePaise * item.quantity, 0);
  const deliveryFeePaise = items.reduce(
    (highest, item) => Math.max(highest, item.deliveryFeePaise ?? 0),
    0,
  );
  return { subtotalPaise, deliveryFeePaise, totalPaise: subtotalPaise + deliveryFeePaise };
}

/** Subscription basket: product prices scale by quantity and days; the highest delivery fee is charged once per delivery day. */
export function calculateSubscriptionBasketTotals(
  items: readonly { pricePerDeliveryPaise: number; deliveryFeePaise?: number; quantity: number }[],
  days: 7 | 30,
): { subtotalPaise: number; deliveryFeePaise: number; discountPaise: number; grandTotalPaise: number } {
  const dailyProductSubtotalPaise = items.reduce(
    (sum, item) => sum + item.pricePerDeliveryPaise * item.quantity,
    0,
  );
  const dailyDeliveryFeePaise = items.reduce(
    (highest, item) => Math.max(highest, item.deliveryFeePaise ?? 0),
    0,
  );
  const subtotalPaise = dailyProductSubtotalPaise * days;
  const deliveryFeePaise = dailyDeliveryFeePaise * days;
  const discountPaise = days === 30 && subtotalPaise + deliveryFeePaise > 0
    ? SUBSCRIPTION_30_DAY_DISCOUNT_PAISE
    : 0;
  return {
    subtotalPaise,
    deliveryFeePaise,
    discountPaise,
    grandTotalPaise: Math.max(0, subtotalPaise + deliveryFeePaise - discountPaise),
  };
}
