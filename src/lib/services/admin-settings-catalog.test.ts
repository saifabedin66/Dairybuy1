import { describe, expect, it } from "vitest";
import {
  ADMIN_SETTING_KEYS,
  formatAdminSettingValue,
} from "@/lib/services/admin-settings-catalog";

describe("admin settings catalogue", () => {
  it("contains only the reviewed non-secret settings", () => {
    expect(ADMIN_SETTING_KEYS).toEqual([
      "currency_code",
      "default_timezone",
      "delivery_fee_paise",
      "min_milk_litres",
    ]);
  });

  it("formats only values that match the reviewed setting type", () => {
    expect(formatAdminSettingValue("currency_code", "INR")).toBe("INR");
    expect(formatAdminSettingValue("default_timezone", "Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(formatAdminSettingValue("delivery_fee_paise", 0)).toMatch(/₹0\.00/);
    expect(formatAdminSettingValue("min_milk_litres", 0.5)).toBe("0.5 L");
  });

  it("hides unknown keys and invalid values instead of rendering arbitrary JSON", () => {
    expect(formatAdminSettingValue("payment_secret", "do-not-show")).toBeNull();
    expect(formatAdminSettingValue("currency_code", { secret: "value" })).toBeNull();
    expect(formatAdminSettingValue("delivery_fee_paise", -1)).toBeNull();
    expect(formatAdminSettingValue("min_milk_litres", "0.5")).toBeNull();
    expect(formatAdminSettingValue("default_timezone", "Not/A-Timezone")).toBeNull();
  });
});
