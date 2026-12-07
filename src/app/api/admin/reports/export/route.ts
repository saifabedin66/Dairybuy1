import { NextResponse } from "next/server";
import { getAdminReportingOrderSummary } from "@/lib/services/admin-reporting";
import { getAdminReportingOrderStatusBreakdown } from "@/lib/services/admin-order-status-reporting";
import { getAdminReportingProductSummary } from "@/lib/services/admin-product-reporting";
import { getAdminReportingSubscriptionSummary } from "@/lib/services/admin-subscription-reporting";
import { getAdminReportingDeliverySummary } from "@/lib/services/admin-delivery-reporting";
import { getAdminReportingInventorySummary, getAdminReportingRefundsWalletSummary } from "@/lib/services/admin-inventory-wallet-reporting";
import { serializeAdminReportCsv } from "@/lib/services/admin-report-csv";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const MAX_EXPORT_ROWS = 500;
const CSV_HEADERS = {
  "Content-Type": "text/csv; charset=utf-8",
  "Cache-Control": "private, no-store, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "Content-Disposition": "attachment",
};

type ReportFilters = {
  fromDate: string;
  toDate: string;
  serviceAreaId: string | null;
  deliverySlotId: string | null;
};

type ServiceFailure = {
  ok: false;
  reason: "invalid_filters" | "unauthenticated" | "forbidden" | "unconfigured" | "role_lookup_failed" | "query_failed";
};

function failureStatus(reason: ServiceFailure["reason"]) {
  switch (reason) {
    case "invalid_filters":
      return 400;
    case "unauthenticated":
      return 401;
    case "forbidden":
      return 403;
    default:
      return 503;
  }
}

function failureResponse(reason: ServiceFailure["reason"]) {
  const status = failureStatus(reason);
  const message = status === 401
    ? "Authentication required."
    : status === 403
      ? "Primary Admin access required."
      : status === 400
        ? "The selected report filters are invalid."
        : "Report export is temporarily unavailable.";
  return NextResponse.json(
    { success: false, error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function inr(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function csvResponse(
  report: string,
  filters: ReportFilters,
  rows: (string | number | null)[][],
) {
  if (rows.length - 1 > MAX_EXPORT_ROWS) {
    return NextResponse.json(
      { success: false, error: "This report is too large to export in one file. Narrow the date range or filters." },
      { status: 413, headers: { "Cache-Control": "no-store" } },
    );
  }

  const csv = serializeAdminReportCsv(rows);
  const filename = `dairybuy-report-${report}-${filters.fromDate}-${filters.toDate}.csv`;
  return new Response(csv, {
    status: 200,
    headers: {
      ...CSV_HEADERS,
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}

export async function GET(request: Request) {
  try {
  const url = new URL(request.url);
  const report = url.searchParams.get("report");
  if (report !== "orders" && report !== "products" && report !== "subscriptions" && report !== "deliveries" && report !== "inventory" && report !== "refunds-wallet") {
    return NextResponse.json(
      { success: false, error: "Select a valid report to export." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const filters: ReportFilters = {
    fromDate: url.searchParams.get("from") ?? "",
    toDate: url.searchParams.get("to") ?? "",
    serviceAreaId: url.searchParams.get("area") || null,
    deliverySlotId: url.searchParams.get("slot") || null,
  };

  if (report === "orders") {
    const [summary, statuses] = await Promise.all([
      getAdminReportingOrderSummary(filters),
      getAdminReportingOrderStatusBreakdown(filters),
    ]);
    if (!summary.ok) return failureResponse(summary.reason);
    if (!statuses.ok) return failureResponse(statuses.reason);

    const rows: (string | number | null)[][] = [[
      "section", "metric", "current_status", "count", "value_paise", "value_inr",
      "cohort", "from_date_kolkata", "to_date_kolkata", "service_area_id", "delivery_slot_id",
    ], [
      "summary", "created_orders", "", summary.data.created_order_count,
      summary.data.created_order_value_paise, inr(summary.data.created_order_value_paise),
      "created_at/current_status_snapshot", filters.fromDate, filters.toDate,
      filters.serviceAreaId, filters.deliverySlotId,
    ], [
      "summary", "delivered_orders", "", summary.data.delivered_order_count,
      summary.data.delivered_order_value_paise, inr(summary.data.delivered_order_value_paise),
      "delivery_date", filters.fromDate, filters.toDate,
      filters.serviceAreaId, filters.deliverySlotId,
    ]];

    for (const row of statuses.data) {
      rows.push([
        "status_breakdown", "created_order_current_status", row.order_status,
        row.order_count, row.gross_order_value_paise, inr(row.gross_order_value_paise),
        "created_at/current_status_snapshot", filters.fromDate, filters.toDate,
        filters.serviceAreaId, filters.deliverySlotId,
      ]);
    }
    return csvResponse(report, filters, rows);
  }

  if (report === "products") {
    const result = await getAdminReportingProductSummary(filters);
    if (!result.ok) return failureResponse(result.reason);
    const rows: (string | number | null)[][] = [[
      "sales_channel", "product_name", "variant_name", "pack_size", "line_count",
      "item_quantity", "quantity_litres", "line_value_paise", "line_value_inr",
      "fallback_value_line_count",
    ]];
    for (const row of result.data) {
      rows.push([
        row.sales_channel, row.product_name, row.variant_name, row.pack_size,
        row.line_count, row.item_quantity, row.quantity_litres,
        row.line_value_paise, inr(row.line_value_paise), row.fallback_value_line_count,
      ]);
    }
    return csvResponse(report, filters, rows);
  }

  if (report === "deliveries") {
    const result = await getAdminReportingDeliverySummary(filters);
    if (!result.ok) return failureResponse(result.reason);
    const rows: (string | number | null)[][] = [[
      "sales_channel", "delivery_status", "delivery_count",
      "cohort", "from_date_kolkata", "to_date_kolkata", "service_area_id", "delivery_slot_id",
    ]];
    for (const row of result.data) {
      rows.push([
        row.sales_channel, row.delivery_status, row.delivery_count,
        "delivery_date", filters.fromDate, filters.toDate,
        filters.serviceAreaId, filters.deliverySlotId,
      ]);
    }
    return csvResponse(report, filters, rows);
  }

  if (report === "inventory") {
    const result = await getAdminReportingInventorySummary({
      fromDate: filters.fromDate,
      toDate: filters.toDate,
      serviceAreaId: filters.serviceAreaId,
    });
    if (!result.ok) return failureResponse(result.reason);
    const rows: (string | number | null)[][] = [[
      "section", "movement_type", "record_count", "quantity_delta",
      "inventory_sku_count", "on_hand_units", "available_units", "reserved_units",
      "safety_stock_units", "below_safety_count", "from_date_kolkata",
      "to_date_kolkata", "service_area_id",
    ]];
    for (const row of result.data) {
      rows.push([
        row.section, row.movement_type, row.record_count, row.quantity_delta,
        row.inventory_sku_count, row.on_hand_units, row.available_units, row.reserved_units,
        row.safety_stock_units, row.below_safety_count,
        filters.fromDate, filters.toDate, filters.serviceAreaId,
      ]);
    }
    return csvResponse(report, filters, rows);
  }

  if (report === "refunds-wallet") {
    const result = await getAdminReportingRefundsWalletSummary({
      fromDate: filters.fromDate,
      toDate: filters.toDate,
    });
    if (!result.ok) return failureResponse(result.reason);
    const d = result.data;
    const rows: (string | number | null)[][] = [
      ["metric", "value", "unit", "cohort", "from_date_kolkata", "to_date_kolkata"],
      ["refund_request_count", d.refund_request_count, "count", "request_created_at/current_status", filters.fromDate, filters.toDate],
      ["pending_request_count", d.pending_request_count, "count", "request_created_at/current_status", filters.fromDate, filters.toDate],
      ["approved_request_count", d.approved_request_count, "count", "request_created_at/current_status", filters.fromDate, filters.toDate],
      ["rejected_request_count", d.rejected_request_count, "count", "request_created_at/current_status", filters.fromDate, filters.toDate],
      ["requested_amount_paise", d.requested_amount_paise, "INR_paise", "request_created_at", filters.fromDate, filters.toDate],
      ["approved_request_amount_paise", d.approved_request_amount_paise, "INR_paise", "request_created_at/current_status", filters.fromDate, filters.toDate],
      ["rejected_request_amount_paise", d.rejected_request_amount_paise, "INR_paise", "request_created_at/current_status", filters.fromDate, filters.toDate],
      ["wallet_credit_count", d.wallet_credit_count, "count", "wallet_transaction_created_at", filters.fromDate, filters.toDate],
      ["wallet_credit_paise", d.wallet_credit_paise, "INR_paise", "wallet_transaction_created_at", filters.fromDate, filters.toDate],
      ["wallet_debit_count", d.wallet_debit_count, "count", "wallet_transaction_created_at", filters.fromDate, filters.toDate],
      ["wallet_debit_paise", d.wallet_debit_paise, "INR_paise", "wallet_transaction_created_at", filters.fromDate, filters.toDate],
      ["current_wallet_liability_paise", d.current_wallet_liability_paise, "INR_paise", "current_point_in_time", filters.fromDate, filters.toDate],
      ["lifetime_wallet_ledger_net_paise", d.lifetime_wallet_ledger_net_paise, "INR_paise", "lifetime_point_in_time", filters.fromDate, filters.toDate],
      ["wallet_reconciliation_delta_paise", d.wallet_reconciliation_delta_paise, "INR_paise", "current_balance_minus_lifetime_ledger", filters.fromDate, filters.toDate],
    ];
    return csvResponse(report, filters, rows);
  }

  const result = await getAdminReportingSubscriptionSummary(filters);
  if (!result.ok) return failureResponse(result.reason);
  const data = result.data;
  const countMetrics: [string, number, string][] = [
    ["subscriptions_created", data.subscription_count, "subscription_created_at/current_status_snapshot"],
    ["active_subscriptions", data.active_count, "subscription_created_at/current_status_snapshot"],
    ["paused_subscriptions", data.paused_count, "subscription_created_at/current_status_snapshot"],
    ["cancelled_subscriptions", data.cancelled_count, "subscription_created_at/current_status_snapshot"],
    ["completed_subscriptions", data.completed_count, "subscription_created_at/current_status_snapshot"],
    ["pending_payment_subscriptions", data.pending_payment_count, "subscription_created_at/current_status_snapshot"],
    ["legacy_per_delivery_subscriptions", data.legacy_subscription_count, "subscription_created_at"],
    ["prepaid_package_cod_subscriptions", data.prepaid_subscription_count, "subscription_created_at"],
    ["package_cod_collections_recorded", data.package_cod_collection_count, "package_collected_at"],
    ["subscription_delivery_records", data.delivery_count, "subscription_delivery_date"],
    ["scheduled_deliveries", data.scheduled_delivery_count, "subscription_delivery_date"],
    ["assigned_deliveries", data.assigned_delivery_count, "subscription_delivery_date"],
    ["out_for_delivery_records", data.out_for_delivery_delivery_count, "subscription_delivery_date"],
    ["delivered_delivery_records", data.delivered_delivery_count, "subscription_delivery_date"],
    ["skipped_delivery_records", data.skipped_delivery_count, "subscription_delivery_date"],
    ["failed_delivery_records", data.failed_delivery_count, "subscription_delivery_date"],
    ["approved_wallet_refund_credits", data.wallet_refund_credit_count, "approved_wallet_credit_created_at"],
  ];
  const rows: (string | number | null)[][] = [[
    "metric", "value", "unit", "amount_paise", "amount_inr", "cohort",
    "from_date_kolkata", "to_date_kolkata", "service_area_id", "delivery_slot_id",
  ]];
  for (const [metric, value, cohort] of countMetrics) {
    rows.push([metric, value, "count", null, null, cohort, filters.fromDate, filters.toDate, filters.serviceAreaId, filters.deliverySlotId]);
  }
  rows.push([
    "package_cod_collected_paise", inr(data.package_cod_collected_paise), "INR",
    data.package_cod_collected_paise, inr(data.package_cod_collected_paise),
    "package_collected_at/prepaid_package_cod", filters.fromDate, filters.toDate,
    filters.serviceAreaId, filters.deliverySlotId,
  ]);
  rows.push([
    "wallet_refund_credit_paise", inr(data.wallet_refund_credit_paise), "non_withdrawable_wallet_credit_INR",
    data.wallet_refund_credit_paise, inr(data.wallet_refund_credit_paise),
    "approved_wallet_credit_created_at", filters.fromDate, filters.toDate,
    filters.serviceAreaId, filters.deliverySlotId,
  ]);
  return csvResponse(report, filters, rows);
  } catch {
    console.error("[api/admin/reports/export] Unexpected export failure");
    return NextResponse.json(
      { success: false, error: "Report export is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
