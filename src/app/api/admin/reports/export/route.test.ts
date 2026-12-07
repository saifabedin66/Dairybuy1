import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminReportingOrderSummary: vi.fn(),
  getAdminReportingOrderStatusBreakdown: vi.fn(),
  getAdminReportingProductSummary: vi.fn(),
  getAdminReportingSubscriptionSummary: vi.fn(),
  getAdminReportingDeliverySummary: vi.fn(),
}));

vi.mock("@/lib/services/admin-reporting", () => ({
  getAdminReportingOrderSummary: mocks.getAdminReportingOrderSummary,
}));
vi.mock("@/lib/services/admin-order-status-reporting", () => ({
  getAdminReportingOrderStatusBreakdown: mocks.getAdminReportingOrderStatusBreakdown,
}));
vi.mock("@/lib/services/admin-product-reporting", () => ({
  getAdminReportingProductSummary: mocks.getAdminReportingProductSummary,
}));
vi.mock("@/lib/services/admin-subscription-reporting", () => ({
  getAdminReportingSubscriptionSummary: mocks.getAdminReportingSubscriptionSummary,
}));
vi.mock("@/lib/services/admin-delivery-reporting", () => ({
  getAdminReportingDeliverySummary: mocks.getAdminReportingDeliverySummary,
}));

import { GET } from "./route";

const filters = {
  fromDate: "2026-12-01",
  toDate: "2026-12-07",
  serviceAreaId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  deliverySlotId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
};

function request(query: string) {
  return new Request(`http://localhost/api/admin/reports/export?${query}`);
}

describe("GET /api/admin/reports/export", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAdminReportingOrderSummary.mockResolvedValue({
      ok: true,
      data: {
        created_order_count: 3,
        created_order_value_paise: 30000,
        delivered_order_count: 2,
        delivered_order_value_paise: 20000,
      },
    });
    mocks.getAdminReportingOrderStatusBreakdown.mockResolvedValue({
      ok: true,
      data: [{ order_status: "delivered", order_count: 2, gross_order_value_paise: 20000 }],
    });
    mocks.getAdminReportingProductSummary.mockResolvedValue({
      ok: true,
      data: [{
        sales_channel: "one_time",
        product_name: "Cow Milk",
        variant_name: "500 ml",
        pack_size: "500 ml",
        line_count: 2,
        item_quantity: 2,
        quantity_litres: 1,
        line_value_paise: 17000,
        fallback_value_line_count: 0,
      }],
    });
    mocks.getAdminReportingDeliverySummary.mockResolvedValue({
      ok: true,
      data: [
        { sales_channel: "one_time", delivery_status: "delivered", delivery_count: 2 },
        { sales_channel: "subscription", delivery_status: "skipped", delivery_count: 1 },
      ],
    });
    mocks.getAdminReportingSubscriptionSummary.mockResolvedValue({
      ok: true,
      data: {
        subscription_count: 4,
        active_count: 2,
        paused_count: 1,
        cancelled_count: 0,
        completed_count: 1,
        pending_payment_count: 0,
        legacy_subscription_count: 2,
        prepaid_subscription_count: 2,
        package_cod_collection_count: 1,
        package_cod_collected_paise: 85000,
        delivery_count: 7,
        scheduled_delivery_count: 2,
        assigned_delivery_count: 1,
        out_for_delivery_delivery_count: 1,
        delivered_delivery_count: 2,
        skipped_delivery_count: 1,
        failed_delivery_count: 0,
        wallet_refund_credit_count: 1,
        wallet_refund_credit_paise: 5000,
      },
    });
  });

  it("rejects unknown report identifiers without querying report services", async () => {
    const response = await GET(request("report=all&from=2026-12-01&to=2026-12-07"));
    expect(response.status).toBe(400);
    expect(mocks.getAdminReportingOrderSummary).not.toHaveBeenCalled();
    expect(mocks.getAdminReportingProductSummary).not.toHaveBeenCalled();
  });

  it("fails closed for an unauthenticated requester", async () => {
    mocks.getAdminReportingProductSummary.mockResolvedValue({
      ok: false,
      reason: "unauthenticated",
    });
    const response = await GET(request("report=products&from=2026-12-01&to=2026-12-07"));
    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("denies a non-primary Admin identity", async () => {
    mocks.getAdminReportingProductSummary.mockResolvedValue({
      ok: false,
      reason: "forbidden",
    });
    const response = await GET(request("report=products&from=2026-12-01&to=2026-12-07"));
    expect(response.status).toBe(403);
  });

  it("rejects invalid date and dimension filters", async () => {
    mocks.getAdminReportingProductSummary.mockResolvedValue({
      ok: false,
      reason: "invalid_filters",
      filterError: "date_range_too_large",
    });
    const response = await GET(request(
      "report=products&from=2025-01-01&to=2026-12-07&area=bad",
    ));
    expect(response.status).toBe(400);
  });

  it("exports the exact Orders page cohorts and current-status rows with the same filters", async () => {
    const response = await GET(request(
      "report=orders&from=2026-12-01&to=2026-12-07" +
      "&area=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" +
      "&slot=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ));
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/csv");
    expect(response.headers.get("content-disposition")).toContain(
      "dairybuy-report-orders-2026-12-01-2026-12-07.csv",
    );
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(mocks.getAdminReportingOrderSummary).toHaveBeenCalledWith(filters);
    expect(mocks.getAdminReportingOrderStatusBreakdown).toHaveBeenCalledWith(filters);
    expect(csv).toContain("created_orders");
    expect(csv).toContain("delivered_orders");
    expect(csv).toContain("delivered");
    expect(csv).toContain("30000");
    expect(csv).toContain("20000");
    expect(csv).not.toContain("@example.com");
  });

  it("exports Products page rows without changing product snapshots or filters", async () => {
    const response = await GET(request(
      "report=products&from=2026-12-01&to=2026-12-07" +
      "&area=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" +
      "&slot=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ));
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(mocks.getAdminReportingProductSummary).toHaveBeenCalledWith(filters);
    expect(csv).toContain("Cow Milk");
    expect(csv).toContain("one_time");
    expect(csv).toContain("17000");
  });

  it("exports subscription metrics with cash and non-withdrawable wallet credits distinguished", async () => {
    const response = await GET(request(
      "report=subscriptions&from=2026-12-01&to=2026-12-07",
    ));
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(mocks.getAdminReportingSubscriptionSummary).toHaveBeenCalledWith({
      fromDate: "2026-12-01",
      toDate: "2026-12-07",
      serviceAreaId: null,
      deliverySlotId: null,
    });
    expect(csv).toContain("package_cod_collected_paise");
    expect(csv).toContain("85000");
    expect(csv).toContain("wallet_refund_credit_paise");
    expect(csv).toContain("5000");
    expect(csv).toContain("non_withdrawable_wallet_credit");
  });

  it("exports delivery outcomes with source channels and original status values", async () => {
    const response = await GET(request(
      "report=deliveries&from=2026-12-01&to=2026-12-07" +
      "&area=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" +
      "&slot=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    ));
    const csv = await response.text();

    expect(response.status).toBe(200);
    expect(mocks.getAdminReportingDeliverySummary).toHaveBeenCalledWith(filters);
    expect(csv).toContain("one_time");
    expect(csv).toContain("subscription");
    expect(csv).toContain("delivered");
    expect(csv).toContain("skipped");
    expect(csv).toContain("delivery_date");
  });

  it("rejects an export above the 500-row cap rather than truncating", async () => {
    mocks.getAdminReportingProductSummary.mockResolvedValue({
      ok: true,
      data: Array.from({ length: 501 }, (_, index) => ({
        sales_channel: "one_time",
        product_name: `Product ${index}`,
        variant_name: "Variant",
        pack_size: null,
        line_count: 1,
        item_quantity: 1,
        quantity_litres: 0,
        line_value_paise: 100,
        fallback_value_line_count: 0,
      })),
    });
    const response = await GET(request("report=products&from=2026-12-01&to=2026-12-07"));
    expect(response.status).toBe(413);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("does not return partial files when an underlying report query fails", async () => {
    mocks.getAdminReportingOrderStatusBreakdown.mockResolvedValue({
      ok: false,
      reason: "query_failed",
    });
    const response = await GET(request("report=orders&from=2026-12-01&to=2026-12-07"));
    expect(response.status).toBe(503);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("fails closed with a generic 503 when a report service throws unexpectedly", async () => {
    mocks.getAdminReportingProductSummary.mockRejectedValueOnce(
      new Error("private database connection detail"),
    );
    const response = await GET(request("report=products&from=2026-12-01&to=2026-12-07"));
    const payload = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(payload.error).toBe("Report export is temporarily unavailable.");
    expect(JSON.stringify(payload)).not.toContain("private database connection detail");
  });
});
