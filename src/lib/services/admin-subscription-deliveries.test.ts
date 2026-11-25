import { describe, expect, it } from "vitest";
import {
  getAvailableAdminSubscriptionDeliveryActions,
  isValidSubscriptionDeliveryDate,
  isValidSubscriptionDeliveryId,
  parseAdminSubscriptionDeliveryFilters,
} from "./admin-subscription-deliveries";

describe("admin subscription delivery filters", () => {
  it("accepts a real UUID and rejects malformed identifiers", () => {
    expect(isValidSubscriptionDeliveryId("550e8400-e29b-41d4-a716-446655440000")).toBe(true);
    expect(isValidSubscriptionDeliveryId("not-a-uuid")).toBe(false);
  });

  it("accepts only real YYYY-MM-DD dates", () => {
    expect(isValidSubscriptionDeliveryDate("2026-11-21")).toBe(true);
    expect(isValidSubscriptionDeliveryDate("2026-02-30")).toBe(false);
    expect(isValidSubscriptionDeliveryDate("21-11-2026")).toBe(false);
  });

  it("ignores invalid date and status filters", () => {
    expect(
      parseAdminSubscriptionDeliveryFilters({
        date: "2026-02-30",
        status: "unexpected",
      }),
    ).toEqual({});
  });

  it("preserves valid date and status filters", () => {
    expect(
      parseAdminSubscriptionDeliveryFilters({
        date: "2026-11-21",
        status: "out_for_delivery",
      }),
    ).toEqual({
      deliveryDate: "2026-11-21",
      status: "out_for_delivery",
    });
  });
});

describe("admin subscription delivery action policy", () => {
  it("allows dispatch and failure for scheduled or assigned deliveries", () => {
    expect(getAvailableAdminSubscriptionDeliveryActions("scheduled")).toEqual(["dispatch", "fail"]);
    expect(getAvailableAdminSubscriptionDeliveryActions("assigned")).toEqual(["dispatch", "fail"]);
  });

  it("allows completion and failure only after dispatch", () => {
    expect(getAvailableAdminSubscriptionDeliveryActions("out_for_delivery")).toEqual(["complete", "fail"]);
  });

  it("does not offer actions for terminal states or unknown values", () => {
    for (const status of ["delivered", "failed", "skipped", "cancelled", "unknown"]) {
      expect(getAvailableAdminSubscriptionDeliveryActions(status)).toEqual([]);
    }
  });
});
