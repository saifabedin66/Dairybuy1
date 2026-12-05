import { describe, expect, it } from "vitest";
import {
  capInventoryAuditFindings,
  filterPhysicalInventoryAuditFindings,
} from "./admin-inventory-audit";

describe("admin inventory audit display", () => {
  it("omits centrally supplied milk and unknown variants", () => {
    const findings = [
      { product_variant_id: "butter" },
      { product_variant_id: "cow-milk" },
      { product_variant_id: "canteen-milk" },
      { product_variant_id: "missing" },
    ];
    const productTypes = new Map<string, string | undefined>([
      ["butter", "grocery_dairy"],
      ["cow-milk", "standard_milk"],
      ["canteen-milk", "canteen_milk"],
    ]);

    expect(filterPhysicalInventoryAuditFindings(findings, productTypes)).toEqual([
      { product_variant_id: "butter" },
    ]);
  });

  it("caps displayed findings and reports when results were omitted", () => {
    const findings = Array.from({ length: 101 }, (_, index) => index);
    const result = capInventoryAuditFindings(findings, 100);

    expect(result.items).toHaveLength(100);
    expect(result.items[99]).toBe(99);
    expect(result.total).toBe(101);
    expect(result.hasMore).toBe(true);
  });

  it("does not mark a complete result as truncated", () => {
    expect(capInventoryAuditFindings(["one", "two"], 100)).toEqual({
      items: ["one", "two"],
      total: 2,
      hasMore: false,
    });
  });
});
