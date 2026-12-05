import { describe, expect, it } from "vitest";
import {
  formatInventoryRupees,
  isValidIdempotencyKey,
  isValidInventoryId,
  isValidServiceAreaId,
  parseAdjustmentQuantity,
  parseReceiptQuantity,
  parseRupeesToPaise,
} from "./admin-inventory";

describe("admin inventory input validation", () => {
  it("converts rupees to integer paise without floating point drift", () => {
    expect(parseRupeesToPaise("12.5")).toBe(1250);
    expect(parseRupeesToPaise("0.01")).toBe(1);
    expect(parseRupeesToPaise("0")).toBe(0);
  });

  it("rejects invalid or over-precision rupee amounts", () => {
    expect(parseRupeesToPaise("-1")).toBeNull();
    expect(parseRupeesToPaise("1.234")).toBeNull();
    expect(parseRupeesToPaise("01.00")).toBeNull();
    expect(parseRupeesToPaise("")).toBeNull();
  });

  it("accepts only positive bounded receipt quantities", () => {
    expect(parseReceiptQuantity("1")).toBe(1);
    expect(parseReceiptQuantity("100")).toBe(100);
    expect(parseReceiptQuantity("0")).toBeNull();
    expect(parseReceiptQuantity("-1")).toBeNull();
    expect(parseReceiptQuantity("1.5")).toBeNull();
  });

  it("allows signed stocktake corrections but not negative spoilage or damage", () => {
    expect(parseAdjustmentQuantity("stocktake_adjustment", "-3")).toBe(-3);
    expect(parseAdjustmentQuantity("stocktake_adjustment", "3")).toBe(3);
    expect(parseAdjustmentQuantity("spoilage", "3")).toBe(3);
    expect(parseAdjustmentQuantity("damage", "-3")).toBeNull();
    expect(parseAdjustmentQuantity("spoilage", "0")).toBeNull();
  });

  it("validates inventory and idempotency UUIDs", () => {
    const valid = "c0a80123-1234-4234-9234-123456789abc";
    expect(isValidInventoryId(valid)).toBe(true);
    expect(isValidIdempotencyKey(valid)).toBe(true);
    expect(isValidInventoryId("not-a-uuid")).toBe(false);
  });

  it("accepts the database seed service-area UUID even with nil version bits", () => {
    expect(isValidServiceAreaId("00000000-0000-0000-0000-000000000001")).toBe(true);
    expect(isValidServiceAreaId("not-a-uuid")).toBe(false);
  });

  it("formats paise as INR", () => {
    expect(formatInventoryRupees(1250)).toContain("12.50");
  });
});
