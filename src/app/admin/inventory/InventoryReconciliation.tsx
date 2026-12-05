import Link from "next/link";
import type { Database } from "@/lib/supabase/types";
import { capInventoryAuditFindings } from "@/lib/services/admin-inventory-audit";

type StockFinding = Database["public"]["Functions"]["audit_inventory_stock"]["Returns"][number];
type ReservationFinding = Database["public"]["Functions"]["audit_inventory_reservations"]["Returns"][number];

const DISPLAY_LIMIT = 100;

function titleForAuditType(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function checkedAtLabel(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

function DisplayCapNotice({ total }: { total: number }) {
  if (total <= DISPLAY_LIMIT) return null;
  return (
    <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      Showing the first {DISPLAY_LIMIT} of {total} findings. Refresh after reviewing this page to check the latest report.
    </p>
  );
}

export function InventoryReconciliation({
  checkedAt,
  stockFindings,
  reservationFindings,
  stockError,
  reservationError,
  variantLabels,
  areaLabels,
}: {
  checkedAt: string;
  stockFindings: StockFinding[];
  reservationFindings: ReservationFinding[];
  stockError: boolean;
  reservationError: boolean;
  variantLabels: Record<string, string>;
  areaLabels: Record<string, string>;
}) {
  const displayedStock = capInventoryAuditFindings(stockFindings, DISPLAY_LIMIT);
  const displayedReservations = capInventoryAuditFindings(reservationFindings, DISPLAY_LIMIT);
  const displayedStockFindings = displayedStock.items;
  const displayedReservationFindings = displayedReservations.items;

  return (
    <section
      id="inventory-reconciliation"
      aria-label="Inventory reconciliation"
      className="mt-8 scroll-mt-28 rounded-2xl border border-[#CBD5E1] bg-[#F8FAFC] p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">Read-only checks</p>
          <h2 className="mt-1 text-xl font-bold text-[#141923]">Inventory reconciliation</h2>
          <p className="mt-1 max-w-3xl text-sm leading-6 text-[#64748B]">
            These reports compare stock counters with the immutable movement ledger. They never change inventory.
          </p>
        </div>
        <p className="text-xs text-[#64748B]">
          Last checked <time dateTime={checkedAt}>{checkedAtLabel(checkedAt)}</time>
        </p>
      </div>

      <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-2">
        <section aria-label="Stock balance audit" className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4">
          <h3 className="text-base font-bold text-[#141923]">Stock balance audit</h3>
          {stockError ? (
            <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              Unable to load stock audit findings. Refresh and retry.
            </p>
          ) : stockFindings.length === 0 ? (
            <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              No stock anomalies found.
            </p>
          ) : (
            <>
              <ul className="mt-3 grid min-w-0 gap-3">
                {displayedStockFindings.map((finding) => (
                  <li key={`${finding.inventory_id}:${finding.audit_type}`}>
                    <article className="min-w-0 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="font-semibold capitalize text-[#78350F]">{titleForAuditType(finding.audit_type)}</h4>
                        <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Needs review</span>
                      </div>
                      <p className="mt-2 break-words text-sm font-medium text-[#141923]">
                        {variantLabels[finding.product_variant_id] ?? "Unknown non-milk SKU"}
                      </p>
                      <p className="mt-1 text-xs text-[#475569]">
                        {finding.service_area_id ? areaLabels[finding.service_area_id] ?? "Unknown service area" : "No service area"}
                        {` · Inventory ${finding.inventory_id.slice(0, 8)}`}
                      </p>
                      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs sm:grid-cols-3">
                        <div><dt className="text-[#64748B]">Available / ledger</dt><dd className="font-semibold text-[#141923]">{finding.recorded_available_stock} / {finding.ledger_available_stock}</dd></div>
                        <div><dt className="text-[#64748B]">Reserved / ledger</dt><dd className="font-semibold text-[#141923]">{finding.recorded_reserved_stock} / {finding.ledger_reserved_stock}</dd></div>
                        <div><dt className="text-[#64748B]">Free / safety</dt><dd className="font-semibold text-[#141923]">{finding.free_stock} / {finding.safety_stock}</dd></div>
                      </dl>
                      <p className="mt-3 break-words text-xs leading-5 text-[#475569]">{finding.detail}</p>
                    </article>
                  </li>
                ))}
              </ul>
              <DisplayCapNotice total={displayedStock.total} />
            </>
          )}
        </section>

        <section aria-label="Reservation audit" className="min-w-0 rounded-xl border border-[#E2E8F0] bg-white p-4">
          <h3 className="text-base font-bold text-[#141923]">Reservation audit</h3>
          {reservationError ? (
            <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              Unable to load reservation audit findings. Refresh and retry.
            </p>
          ) : reservationFindings.length === 0 ? (
            <p className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
              No reservation anomalies found.
            </p>
          ) : (
            <>
              <ul className="mt-3 grid min-w-0 gap-3">
                {displayedReservationFindings.map((finding, index) => (
                  <li key={`${finding.inventory_id}:${finding.order_id ?? "inventory"}:${finding.audit_type}:${index}`}>
                    <article className="min-w-0 rounded-lg border border-amber-200 bg-amber-50/60 p-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <h4 className="font-semibold capitalize text-[#78350F]">{titleForAuditType(finding.audit_type)}</h4>
                        <div className="flex items-center gap-3">
                          <span className="rounded-full bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Needs review</span>
                          {finding.order_id ? (
                            <Link href={`/admin/orders/${finding.order_id}`} className="text-xs font-semibold text-[#0369A1] underline">
                              View order
                            </Link>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-2 break-words text-sm font-medium text-[#141923]">
                        {variantLabels[finding.product_variant_id] ?? "Unknown non-milk SKU"}
                      </p>
                      <p className="mt-1 text-xs text-[#475569]">
                        {finding.service_area_id ? areaLabels[finding.service_area_id] ?? "Unknown service area" : "No service area"}
                        {finding.order_status ? ` · ${finding.order_status.replaceAll("_", " ")}` : ""}
                        {` · Inventory ${finding.inventory_id.slice(0, 8)}`}
                      </p>
                      <p className="mt-3 text-xs font-semibold text-[#141923]">
                        Reserved counter / ledger: {finding.recorded_reserved_stock} / {finding.ledger_reserved_stock}
                      </p>
                      <p className="mt-2 break-words text-xs leading-5 text-[#475569]">{finding.detail}</p>
                    </article>
                  </li>
                ))}
              </ul>
              <DisplayCapNotice total={displayedReservations.total} />
            </>
          )}
        </section>
      </div>
    </section>
  );
}
