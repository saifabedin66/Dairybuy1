import "server-only";

import { getAdminContext } from "@/lib/services/admin-authorization";
import {
  validateAdminReportingOrderFilters,
  type AdminReportingFilterError,
  type AdminReportingOrderFilters,
} from "@/lib/services/admin-reporting-filters";
import type { Database } from "@/lib/supabase/types";

export type AdminReportingDeliverySummary =
  Database["public"]["Functions"]["get_admin_reporting_delivery_summary"]["Returns"][number];

export async function getAdminReportingDeliverySummary(
  filters: Omit<AdminReportingOrderFilters, "status">,
): Promise<
  | { ok: true; data: AdminReportingDeliverySummary[] }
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
    "get_admin_reporting_delivery_summary",
    {
      p_from_date: filters.fromDate,
      p_to_date: filters.toDate,
      p_service_area_id: filters.serviceAreaId ?? null,
      p_delivery_slot_id: filters.deliverySlotId ?? null,
    },
  );

  if (error || !data) {
    console.error("[admin/reports] delivery summary RPC failed", {
      code: error?.code ?? "empty_result",
    });
    return { ok: false, reason: "query_failed" };
  }

  return { ok: true, data };
}
