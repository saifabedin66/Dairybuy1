import "server-only";

import { getAdminContext } from "@/lib/services/admin-authorization";
import type { Database } from "@/lib/supabase/types";

export type AdminReportOrderStatus =
  Database["public"]["Enums"]["order_status_enum"];

export type AdminReportingOrderFilters = {
  fromDate: string;
  toDate: string;
  serviceAreaId?: string | null;
  deliverySlotId?: string | null;
  status?: AdminReportOrderStatus | null;
};

export type AdminReportingOrderSummary =
  Database["public"]["Functions"]["get_admin_reporting_order_summary"]["Returns"][number];

export type AdminReportingFilterError =
  | "invalid_from_date"
  | "invalid_to_date"
  | "date_range_reversed"
  | "date_range_too_large"
  | "invalid_service_area"
  | "invalid_delivery_slot"
  | "invalid_status";

const MAX_REPORT_RANGE_DAYS = 366;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER_STATUSES: readonly AdminReportOrderStatus[] = [
  "draft",
  "pending_confirmation",
  "confirmed",
  "processing",
  "out_for_delivery",
  "delivered",
  "cancelled",
  "failed",
];

function parseIsoDate(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const timestamp = Date.parse(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(timestamp)) return null;
  return new Date(timestamp).toISOString().slice(0, 10) === value
    ? timestamp
    : null;
}

export function validateAdminReportingOrderFilters(
  filters: AdminReportingOrderFilters,
): { ok: true } | { ok: false; error: AdminReportingFilterError } {
  const from = parseIsoDate(filters.fromDate);
  if (from === null) return { ok: false, error: "invalid_from_date" };

  const to = parseIsoDate(filters.toDate);
  if (to === null) return { ok: false, error: "invalid_to_date" };
  if (from > to) return { ok: false, error: "date_range_reversed" };
  if ((to - from) / 86_400_000 > MAX_REPORT_RANGE_DAYS) {
    return { ok: false, error: "date_range_too_large" };
  }

  if (
    filters.serviceAreaId != null &&
    !UUID_PATTERN.test(filters.serviceAreaId)
  ) {
    return { ok: false, error: "invalid_service_area" };
  }
  if (
    filters.deliverySlotId != null &&
    !UUID_PATTERN.test(filters.deliverySlotId)
  ) {
    return { ok: false, error: "invalid_delivery_slot" };
  }
  if (
    filters.status != null &&
    !ORDER_STATUSES.includes(filters.status)
  ) {
    return { ok: false, error: "invalid_status" };
  }

  return { ok: true };
}

/** Reads the bounded one-time-order aggregate; the database independently enforces Primary Admin access. */
export async function getAdminReportingOrderSummary(
  filters: AdminReportingOrderFilters,
): Promise<
  | { ok: true; data: AdminReportingOrderSummary }
  | {
      ok: false;
      reason: "invalid_filters" | "unauthenticated" | "forbidden" | "unconfigured" | "role_lookup_failed" | "query_failed";
      filterError?: AdminReportingFilterError;
    }
> {
  const validation = validateAdminReportingOrderFilters(filters);
  if (!validation.ok) {
    return { ok: false, reason: "invalid_filters", filterError: validation.error };
  }

  const context = await getAdminContext();
  if (!context.ok) return { ok: false, reason: context.reason };

  const { data, error } = await context.supabase.rpc(
    "get_admin_reporting_order_summary",
    {
      p_from_date: filters.fromDate,
      p_to_date: filters.toDate,
      p_service_area_id: filters.serviceAreaId ?? null,
      p_delivery_slot_id: filters.deliverySlotId ?? null,
      p_order_status: filters.status ?? null,
    },
  );

  if (error || !data?.[0]) {
    console.error("[admin/reports] order summary RPC failed", {
      code: error?.code ?? "empty_result",
    });
    return { ok: false, reason: "query_failed" };
  }

  return { ok: true, data: data[0] };
}
