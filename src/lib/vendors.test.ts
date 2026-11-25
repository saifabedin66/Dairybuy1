import { describe, expect, it } from "vitest";
import { canteenMilkVendor, findMilkVendor, getVisibleOptions, isMilkOrderingAvailable, milkVendors } from "@/lib/milk";

const approved = ["Healthy Haryana Milk Centre","VIP Pure Milk","Ghosh Dairy"] as const;
function vendor(id: string) { const found = findMilkVendor(id); if (!found) throw new Error(`Missing ${id}`); return found; }

describe("approved Dairybuy milk vendors", () => {
  it("keeps only the three confirmed regular vendors", () => expect(milkVendors.map((v) => v.name)).toEqual([...approved]));
  it("has unique ids", () => expect(new Set(milkVendors.map((v) => v.id)).size).toBe(milkVendors.length));
  it("keeps Healthy Haryana cow and buffalo CSV totals equal", () => {
    const hh = vendor("healthy-haryana");
    const cow = hh.verifiedOptions.find((o) => o.type === "cow");
    const buffalo = hh.verifiedOptions.find((o) => o.type === "buffalo");
    expect(cow?.price500mlInr).toBe(41); expect(cow?.pricePerLitreInr).toBe(78);
    expect(buffalo?.price500mlInr).toBe(41); expect(buffalo?.pricePerLitreInr).toBe(78);
  });
  it("uses updated VIP and Ghosh cow/buffalo prices", () => {
    const vip = vendor("vip-pure");
    expect(vip.verifiedOptions.find((o) => o.type === "cow")?.price500mlInr).toBe(48);
    expect(vip.verifiedOptions.find((o) => o.type === "cow")?.pricePerLitreInr).toBe(92);
    expect(vip.verifiedOptions.find((o) => o.type === "buffalo")?.price500mlInr).toBe(48);
    expect(vip.verifiedOptions.find((o) => o.type === "buffalo")?.pricePerLitreInr).toBe(92);
    const ghosh = vendor("ghosh-dairy");
    expect(ghosh.verifiedOptions.find((o) => o.type === "cow")?.price500mlInr).toBe(53);
    expect(ghosh.verifiedOptions.find((o) => o.type === "cow")?.pricePerLitreInr).toBe(100);
    expect(ghosh.verifiedOptions.find((o) => o.type === "buffalo")?.pricePerLitreInr).toBe(113);
  });
  it("reports milk ordering available through confirmed vendors", () => expect(isMilkOrderingAvailable()).toBe(true));
  it("filters cow and buffalo options", () => {
    expect(getVisibleOptions(vendor("healthy-haryana"),"all")).toHaveLength(2);
    expect(getVisibleOptions(vendor("healthy-haryana"),"cow")).toHaveLength(1);
  });
});

describe("Canteen Milk Centre CSV pricing", () => {
  it("remains a single-vendor arrangement", () => {
    expect(canteenMilkVendor.id).toBe("canteen-milk-centre");
    expect(canteenMilkVendor.vendorChoiceShown).toBe(false);
    expect(canteenMilkVendor.orderable).toBe(true);
  });
  it("uses ₹29 and ₹50 as final per-delivery prices with free delivery", () => {
    expect(canteenMilkVendor.pricing[0]).toMatchObject({
      litres:0.5, milkPriceInr:29, deliveryFeeInr:0, totalPerDeliveryInr:29,
      plan7DayInr:203, plan30DayInr:870,
    });
    expect(canteenMilkVendor.pricing[1]).toMatchObject({
      litres:1, milkPriceInr:50, deliveryFeeInr:0, totalPerDeliveryInr:50,
      plan7DayInr:350, plan30DayInr:1500,
    });
  });
});
