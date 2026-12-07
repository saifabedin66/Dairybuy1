import "server-only";

import { getAdminContext } from "@/lib/services/admin-authorization";
import {
  validateAdminReportingOrderFilters,
  type AdminReportingFilterError,
  type AdminReportingOrderFilters,
} from "@/lib/services/admin-reporting-filters";
import type { Database } from "@/lib/supabase/types";

export type AdminReportingSubscriptionSummary =
  Database["public"]["Functions"]["get_admin_reporting_subscription_summary"]["Returns"][number];

/** Reads bounded subscription lifecycle, package COD, delivery and wallet-credit aggregates. */
export async function getAdminReportingSubscriptionSummary(
  filters: Omit<AdminReportingOrderFilters, "status">,
): Promise<
  | { ok: true; data: AdminReportingSubscriptionSummary }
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
    "get_admin_reporting_subscription_summary",
    {
      p_from_date: filters.fromDate,
      p_to_date: filters.toDate,
      p_service_area_id: filters.serviceAreaId ?? null,
      p_delivery_slot_id: filters.deliverySlotId ?? null,
    },
  );

  if (error || !data?.[0]) {
    console.error("[admin/reports] subscription summary RPC failed", {
      code: error?.code ?? "empty_result",
    });
    return { ok: false, reason: "query_failed" };
  }

  return { ok: true, data: data[0] };
}
