import { describe, expect, it } from "vitest";
import { buildAdminReportExportHref } from "./admin-report-export";

describe("buildAdminReportExportHref", () => {
  it("retains all normalized report filters in a deterministic URL", () => {
    expect(
      buildAdminReportExportHref("products", {
        fromDate: "2026-12-01",
        toDate: "2026-12-07",
        serviceAreaId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        deliverySlotId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
      }),
    ).toBe(
      "/api/admin/reports/export?report=products&from=2026-12-01&to=2026-12-07" +
      "&area=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" +
      "&slot=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    );
  });

  it("omits absent optional filters", () => {
    expect(
      buildAdminReportExportHref("orders", {
        fromDate: "2026-12-01",
        toDate: "2026-12-07",
      }),
    ).toBe("/api/admin/reports/export?report=orders&from=2026-12-01&to=2026-12-07");
  });

  it("supports all fixed report identifiers", () => {
    for (const report of ["orders", "products", "subscriptions"] as const) {
      expect(buildAdminReportExportHref(report, {
        fromDate: "2026-12-01",
        toDate: "2026-12-07",
      })).toContain(`report=${report}`);
    }
  });
});
