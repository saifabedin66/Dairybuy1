export const INVENTORY_ADJUSTMENT_TYPES = [
  "spoilage",
  "damage",
  "stocktake_adjustment",
] as const;

export type InventoryAdjustmentType =
  (typeof INVENTORY_ADJUSTMENT_TYPES)[number];

export function parseRupeesToPaise(value: string): number | null {
  const normalized = value.trim();
  const match = /^(?:0|[1-9]\d*)(?:\.(\d{1,2}))?$/.exec(normalized);
  if (!match) return null;

  const [whole = "0", fraction = ""] = normalized.split(".");
  const paise = Number(whole) * 100 + Number((fraction + "00").slice(0, 2));
  if (!Number.isSafeInteger(paise) || paise > 2_147_483_647) return null;
  return paise;
}

export function parseReceiptQuantity(value: string): number | null {
  if (!/^[1-9]\d*$/.test(value.trim())) return null;
  const quantity = Number(value);
  return Number.isSafeInteger(quantity) && quantity <= 1_000_000
    ? quantity
    : null;
}

export function parseAdjustmentQuantity(
  type: InventoryAdjustmentType,
  value: string,
): number | null {
  const normalized = value.trim();
  if (!/^-?[1-9]\d*$/.test(normalized)) return null;
  const quantity = Number(normalized);
  if (!Number.isSafeInteger(quantity) || Math.abs(quantity) > 1_000_000) {
    return null;
  }
  if (type !== "stocktake_adjustment" && quantity < 0) return null;
  return quantity;
}

export function isValidInventoryId(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function isValidServiceAreaId(value: string): boolean {
  // PostgreSQL accepts UUID values independently of RFC version/variant bits;
  // the launch service area uses the all-zero seed namespace.
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function isValidIdempotencyKey(value: string): boolean {
  return isValidInventoryId(value);
}

export function formatInventoryRupees(paise: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}
