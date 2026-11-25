import { describe, expect, it } from "vitest";
import { CONFIRMED_MILK_PRICING } from "./vendor-service";

describe("updated customer milk pricing", () => {
  it("contains the 14 confirmed vendor, milk-type and pack combinations", () => {
    expect(CONFIRMED_MILK_PRICING).toHaveLength(14);
  });

  it("uses the customer per-delivery amount as the final amount with no extra fee", () => {
    for (const row of CONFIRMED_MILK_PRICING) {
      expect(row.deliveryFeePaise).toBe(0);
      expect(row.totalCustomerPerDeliveryPaise).toBe(row.pricePerDeliveryPaise);
      expect(row.plan7DayPaise).toBe(row.pricePerDeliveryPaise * 7);
      expect(row.plan30DayPaise).toBe(row.pricePerDeliveryPaise * 30);
    }
  });

  it.each([
    ["healthy-haryana", "cow", "500 ml", 4100],
    ["healthy-haryana", "buffalo", "1 L", 7800],
    ["vip-pure", "cow", "1 L", 9200],
    ["vip-pure", "buffalo", "500 ml", 4800],
    ["ghosh-dairy", "cow", "500 ml", 5300],
    ["ghosh-dairy", "buffalo", "1 L", 11300],
    ["canteen-milk-centre", "canteen", "500 ml", 2900],
    ["canteen-milk-centre", "canteen", "1 L", 5000],
  ])("maps %s %s %s to the updated customer price", (vendorId, milkType, packSize, price) => {
    const row = CONFIRMED_MILK_PRICING.find(
      (entry) => entry.vendorId === vendorId &&
        entry.milkType === milkType &&
        entry.packSize === packSize,
    );
    expect(row?.pricePerDeliveryPaise).toBe(price);
  });
});
