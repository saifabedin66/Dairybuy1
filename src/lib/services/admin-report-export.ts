export type AdminReportExportType = "orders" | "products" | "subscriptions" | "deliveries" | "inventory" | "refunds-wallet";

export type AdminReportExportFilters = {
  fromDate: string;
  toDate: string;
  serviceAreaId?: string | null;
  deliverySlotId?: string | null;
};

/** Builds a same-filter CSV download URL without introducing a second filter model. */
export function buildAdminReportExportHref(
  report: AdminReportExportType,
  filters: AdminReportExportFilters,
): string {
  const params = new URLSearchParams({
    report,
    from: filters.fromDate,
    to: filters.toDate,
  });

  if (filters.serviceAreaId) params.set("area", filters.serviceAreaId);
  if (filters.deliverySlotId) params.set("slot", filters.deliverySlotId);

  return `/api/admin/reports/export?${params.toString()}`;
}
