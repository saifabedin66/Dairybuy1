import { describe, expect, it } from "vitest";

import {
  validateAdminReportingOrderFilters,
  type AdminReportingOrderFilters,
} from "@/lib/services/admin-reporting-filters";

const validFilters: AdminReportingOrderFilters = {
  fromDate: "2026-12-01",
  toDate: "2026-12-07",
};

describe("validateAdminReportingOrderFilters", () => {
  it("accepts a valid date range and optional filters", () => {
    expect(
      validateAdminReportingOrderFilters({
        ...validFilters,
        serviceAreaId: "00000000-0000-4000-8000-000000000001",
        deliverySlotId: "00000000-0000-4000-8000-000000000011",
        status: "delivered",
      }),
    ).toEqual({ ok: true });
  });

  it("rejects malformed and impossible ISO dates", () => {
    expect(
      validateAdminReportingOrderFilters({
        ...validFilters,
        fromDate: "07-12-2026",
      }),
    ).toEqual({ ok: false, error: "invalid_from_date" });

    expect(
      validateAdminReportingOrderFilters({
        ...validFilters,
        toDate: "2026-02-29",
      }),
    ).toEqual({ ok: false, error: "invalid_to_date" });
  });

  it("rejects reversed date ranges", () => {
    expect(
      validateAdminReportingOrderFilters({
        fromDate: "2026-12-08",
        toDate: "2026-12-07",
      }),
    ).toEqual({ ok: false, error: "date_range_reversed" });
  });

  it("accepts the inclusive 367-calendar-day maximum", () => {
    expect(
      validateAdminReportingOrderFilters({
        fromDate: "2026-01-01",
        toDate: "2027-01-02",
      }),
    ).toEqual({ ok: true });
  });

  it("rejects ranges longer than 367 calendar days", () => {
    expect(
      validateAdminReportingOrderFilters({
        fromDate: "2026-01-01",
        toDate: "2027-01-03",
      }),
    ).toEqual({ ok: false, error: "date_range_too_large" });
  });

  it("rejects malformed service-area and delivery-slot identifiers", () => {
    expect(
      validateAdminReportingOrderFilters({
        ...validFilters,
        serviceAreaId: "not-a-uuid",
      }),
    ).toEqual({ ok: false, error: "invalid_service_area" });

    expect(
      validateAdminReportingOrderFilters({
        ...validFilters,
        deliverySlotId: "not-a-uuid",
      }),
    ).toEqual({ ok: false, error: "invalid_delivery_slot" });
  });

  it("rejects unsupported runtime status values", () => {
    expect(
      validateAdminReportingOrderFilters({
        ...validFilters,
        status: "root" as NonNullable<AdminReportingOrderFilters["status"]>,
      }),
    ).toEqual({ ok: false, error: "invalid_status" });
  });

  it("allows omitted optional filters", () => {
    expect(validateAdminReportingOrderFilters(validFilters)).toEqual({
      ok: true,
    });
  });
});
