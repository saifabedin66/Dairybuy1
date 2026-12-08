import { describe, expect, it } from "vitest";
import { buildAdminReportExportHref } from "./admin-report-export";

describe("delivery report export URL", () => {
  it("preserves the selected Kolkata date, area and slot filters", () => {
    expect(buildAdminReportExportHref("deliveries", {
      fromDate: "2026-12-01",
      toDate: "2026-12-07",
      serviceAreaId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
      deliverySlotId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    })).toBe(
      "/api/admin/reports/export?report=deliveries&from=2026-12-01&to=2026-12-07" +
      "&area=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" +
      "&slot=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    );
  });
});

describe("canonical COD report link", () => {
  it("carries the selected Kolkata dates and valid service area without inventing a second COD report", async () => {
    const { buildAdminCodReportHref } = await import("./admin-report-export");
    expect(buildAdminCodReportHref({
      fromDate: "2026-12-01",
      toDate: "2026-12-07",
      serviceAreaId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    })).toBe("/admin/cod?from=2026-12-01&to=2026-12-07&area=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  });

  it("omits an absent service-area filter", async () => {
    const { buildAdminCodReportHref } = await import("./admin-report-export");
    expect(buildAdminCodReportHref({ fromDate: "2026-12-01", toDate: "2026-12-07" }))
      .toBe("/admin/cod?from=2026-12-01&to=2026-12-07");
  });
});
