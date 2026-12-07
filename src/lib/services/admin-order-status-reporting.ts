import "server-only";

import { getAdminContext } from "@/lib/services/admin-authorization";
import {
  validateAdminReportingOrderFilters,
  type AdminReportingFilterError,
  type AdminReportingOrderFilters,
} from "@/lib/services/admin-reporting-filters";
import type { Database } from "@/lib/supabase/types";

export type AdminReportingOrderStatusBreakdown =
  Database["public"]["Functions"]["get_admin_reporting_order_status_breakdown"]["Returns"][number];

/** Reads the bounded creation-cohort status breakdown; the database independently enforces Primary Admin access. */
export async function getAdminReportingOrderStatusBreakdown(
  filters: Omit<AdminReportingOrderFilters, "status">,
): Promise<
  | { ok: true; data: AdminReportingOrderStatusBreakdown[] }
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
    "get_admin_reporting_order_status_breakdown",
    {
      p_from_date: filters.fromDate,
      p_to_date: filters.toDate,
      p_service_area_id: filters.serviceAreaId ?? null,
      p_delivery_slot_id: filters.deliverySlotId ?? null,
    },
  );

  if (error || !data) {
    console.error("[admin/reports] order status breakdown RPC failed", {
      code: error?.code ?? "empty_result",
    });
    return { ok: false, reason: "query_failed" };
  }

  return { ok: true, data };
}
