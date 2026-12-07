import type { Json } from "@/lib/supabase/types";

export const ADMIN_SETTINGS = [
  {
    key: "currency_code",
    label: "Currency code",
    area: "Display formatting",
    owner: "Platform",
    runtimeNote: "Report formatting currently uses INR directly in application code. This stored row is reference-only.",
  },
  {
    key: "default_timezone",
    label: "Default timezone",
    area: "Date and time",
    owner: "Platform",
    runtimeNote: "Date helpers currently use Asia/Kolkata directly in application code. This stored row is reference-only.",
  },
  {
    key: "delivery_fee_paise",
    label: "Delivery fee",
    area: "Pricing",
    owner: "Pricing",
    runtimeNote: "The pricing service currently defines a zero delivery fee in code. This stored row is not the runtime pricing authority.",
  },
  {
    key: "min_milk_litres",
    label: "Minimum milk volume",
    area: "Cart validation",
    owner: "Storefront",
    runtimeNote: "The pricing service currently defines 0.5 L in code. This stored row is not the runtime validation authority.",
  },
] as const;

export const ADMIN_SETTING_KEYS = ADMIN_SETTINGS.map((setting) => setting.key);

export type AdminSettingKey = (typeof ADMIN_SETTINGS)[number]["key"];

export function formatAdminSettingValue(
  key: string,
  value: Json,
): string | null {
  switch (key) {
    case "currency_code":
      return typeof value === "string" && /^[A-Z]{3}$/.test(value)
        ? value
        : null;
    case "default_timezone":
      if (typeof value !== "string" || !value.trim()) return null;
      try {
        new Intl.DateTimeFormat("en-IN", { timeZone: value }).format(0);
        return value;
      } catch {
        return null;
      }
    case "delivery_fee_paise":
      return typeof value === "number" &&
        Number.isSafeInteger(value) &&
        value >= 0
        ? new Intl.NumberFormat("en-IN", {
            style: "currency",
            currency: "INR",
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          }).format(value / 100)
        : null;
    case "min_milk_litres":
      return typeof value === "number" &&
        Number.isFinite(value) &&
        value > 0
        ? `${value} L`
        : null;
    default:
      return null;
  }
}
