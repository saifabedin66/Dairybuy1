import { describe, expect, it } from "vitest";
import {
  getAvailableAdminSubscriptionDeliveryActions,
  getAdminSubscriptionDeliveryPageRange,
  isValidSubscriptionDeliveryDate,
  isValidSubscriptionDeliveryId,
  parseAdminSubscriptionDeliveryFilters,
  buildAdminSubscriptionDeliveryPageHref,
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
    ).toEqual({ page: 1 });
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
      page: 1,
    });
  });

  it("defaults to page one and rejects invalid, negative, and oversized pages", () => {
    expect(parseAdminSubscriptionDeliveryFilters({})).toEqual({ page: 1 });
    for (const page of ["0", "-1", "1.5", "abc", "10001"]) {
      expect(parseAdminSubscriptionDeliveryFilters({ page }).page).toBe(1);
    }
  });

  it("preserves valid date and status filters with a bounded one-based page", () => {
    expect(parseAdminSubscriptionDeliveryFilters({
      date: "2026-11-21",
      status: "scheduled",
      page: "2",
    })).toEqual({ deliveryDate: "2026-11-21", status: "scheduled", page: 2 });
  });

  it("computes adjacent non-overlapping 50-row ranges", () => {
    expect(getAdminSubscriptionDeliveryPageRange(1)).toEqual({ from: 0, to: 49 });
    expect(getAdminSubscriptionDeliveryPageRange(2)).toEqual({ from: 50, to: 99 });
    expect(getAdminSubscriptionDeliveryPageRange(3)).toEqual({ from: 100, to: 149 });
  });

  it("keeps date and status filters when building page navigation links", () => {
    expect(buildAdminSubscriptionDeliveryPageHref({
      deliveryDate: "2026-11-21",
      status: "out_for_delivery",
      page: 1,
    }, 2)).toBe("/admin/subscription-deliveries?date=2026-11-21&status=out_for_delivery&page=2");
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
