import "server-only";

import { getAdminContext } from "@/lib/services/admin-authorization";
import {
  validateAdminReportingOrderFilters,
  type AdminReportingFilterError,
} from "@/lib/services/admin-reporting-filters";
import type { Database } from "@/lib/supabase/types";

export type AdminReportingInventoryRow =
  Database["public"]["Functions"]["get_admin_reporting_inventory_summary"]["Returns"][number];
export type AdminReportingRefundsWalletSummary =
  Database["public"]["Functions"]["get_admin_reporting_refunds_wallet_summary"]["Returns"][number];

type ReportingFailure = {
  ok: false;
  reason: "invalid_filters" | "unauthenticated" | "forbidden" | "unconfigured" | "role_lookup_failed" | "query_failed";
  filterError?: AdminReportingFilterError;
};

function validateDateRange(fromDate: string, toDate: string) {
  return validateAdminReportingOrderFilters({
    fromDate,
    toDate,
    serviceAreaId: null,
    deliverySlotId: null,
    status: null,
  });
}

export async function getAdminReportingInventorySummary(filters: {
  fromDate: string;
  toDate: string;
  serviceAreaId?: string | null;
}): Promise<{ ok: true; data: AdminReportingInventoryRow[] } | ReportingFailure> {
  const validation = validateAdminReportingOrderFilters({
    fromDate: filters.fromDate,
    toDate: filters.toDate,
    serviceAreaId: filters.serviceAreaId ?? null,
    deliverySlotId: null,
    status: null,
  });
  if (!validation.ok) return { ok: false, reason: "invalid_filters", filterError: validation.error };

  const context = await getAdminContext();
  if (!context.ok) return { ok: false, reason: context.reason };

  const { data, error } = await context.supabase.rpc("get_admin_reporting_inventory_summary", {
    p_from_date: filters.fromDate,
    p_to_date: filters.toDate,
    p_service_area_id: filters.serviceAreaId ?? null,
  });
  if (error || !data) {
    console.error("[admin/reports] inventory summary RPC failed", { code: error?.code ?? "empty_result" });
    return { ok: false, reason: "query_failed" };
  }
  return { ok: true, data };
}

export async function getAdminReportingRefundsWalletSummary(filters: {
  fromDate: string;
  toDate: string;
}): Promise<{ ok: true; data: AdminReportingRefundsWalletSummary } | ReportingFailure> {
  const validation = validateDateRange(filters.fromDate, filters.toDate);
  if (!validation.ok) return { ok: false, reason: "invalid_filters", filterError: validation.error };

  const context = await getAdminContext();
  if (!context.ok) return { ok: false, reason: context.reason };

  const { data, error } = await context.supabase.rpc("get_admin_reporting_refunds_wallet_summary", {
    p_from_date: filters.fromDate,
    p_to_date: filters.toDate,
  });
  const summary = data?.[0];
  if (error || !summary || data.length !== 1) {
    console.error("[admin/reports] refunds/wallet summary RPC failed", { code: error?.code ?? "empty_result" });
    return { ok: false, reason: "query_failed" };
  }
  return { ok: true, data: summary };
}
