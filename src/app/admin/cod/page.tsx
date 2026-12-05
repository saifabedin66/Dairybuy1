import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import {
  correctCashHandoverAction,
  reviewCashHandoverAction,
  submitCashHandoverAction,
} from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type SearchParams = Record<string, string | string[] | undefined>;
type CodReportRow = {
  order_id: string;
  order_number: string;
  business_date: string;
  service_area_id: string;
  service_area_name: string;
  delivery_slot: string;
  staff_id: string | null;
  staff_name: string;
  collection_id: string | null;
  collection_status: string;
  amount_collected_paise: number;
  order_total_paise: number;
  variance_paise: number;
  collected_at: string | null;
  handover_id: string | null;
  handover_number: string | null;
  handover_status: string | null;
  handover_expected_paise: number | null;
  handover_received_paise: number | null;
  total_count: number;
};
type UnhandedCollection = {
  collection_id: string;
  order_id: string;
  order_number: string;
  business_date: string;
  service_area_id: string;
  service_area_name: string;
  delivery_slot_id: string;
  delivery_slot: string;
  amount_collected_paise: number;
  collection_status: string;
  collected_at: string;
};
type AreaRow = { id: string; name: string };
type CodRpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;

function formatInr(paise: number | null | undefined) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format((paise ?? 0) / 100);
}

function kolkataToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value])) as Record<string, string>;
  return `${values["year"]}-${values["month"]}-${values["day"]}`;
}

function shiftDate(value: string, days: number) {
  const date = new Date(`${value}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function validDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pageNumber(value: unknown) {
  if (typeof value !== "string" || !/^[1-9]\d{0,3}$/.test(value)) return 1;
  const parsed = Number(value);
  return parsed <= 2000 ? parsed : 1;
}

function reportHref(params: SearchParams, page: number) {
  const query = new URLSearchParams();
  for (const key of ["from", "to", "area", "staff"]) {
    const value = params[key];
    if (typeof value === "string" && value) query.set(key, value);
  }
  query.set("page", String(page));
  return `/admin/cod?${query.toString()}`;
}

function param(params: SearchParams, key: string) {
  const value = params[key];
  return typeof value === "string" ? value : "";
}

function statusLabel(value: string | null | undefined) {
  return (value ?? "not recorded").replaceAll("_", " ");
}

export default async function AdminCodPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const today = kolkataToday();
  const defaultFrom = shiftDate(today, -30);
  const fromCandidate = param(params, "from");
  const toCandidate = param(params, "to");
  const fromDate = validDate(fromCandidate) ? fromCandidate : defaultFrom;
  const toDate = validDate(toCandidate) ? toCandidate : today;
  const invalidDateFilter = (!!fromCandidate && !validDate(fromCandidate)) || (!!toCandidate && !validDate(toCandidate));
  const rangeDays = (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86_400_000;
  const validRange = rangeDays >= 0 && rangeDays <= 366;
  const reportFrom = validRange ? fromDate : defaultFrom;
  const reportTo = validRange ? toDate : today;
  const areaCandidate = param(params, "area");
  const staffCandidate = param(params, "staff");
  const areaFilter = areaCandidate && UUID_PATTERN.test(areaCandidate) ? areaCandidate : "";
  const staffFilter = staffCandidate && UUID_PATTERN.test(staffCandidate) ? staffCandidate : "";
  const invalidFilter = (!!areaCandidate && !areaFilter) || (!!staffCandidate && !staffFilter);
  const requestedPage = pageNumber(param(params, "page"));
  const pageSize = 50;
  const reportOffset = (requestedPage - 1) * pageSize;
  const { supabase } = await requireAdmin();
  const rpc = supabase.rpc as unknown as CodRpc;

  const [reportResult, unhandedResult, areasResult] = await Promise.all([
    rpc.call(supabase, "get_admin_cod_financial_report_page", {
      p_from_date: reportFrom,
      p_to_date: reportTo,
      p_service_area_id: areaFilter || null,
      p_staff_id: staffFilter || null,
      p_limit: pageSize,
      p_offset: reportOffset,
    }),
    rpc.call(supabase, "get_my_unhanded_cod_collections", {}),
    supabase.from("service_areas").select("id,name").eq("is_active", true).order("name"),
  ]);

  if (reportResult.error || unhandedResult.error || areasResult.error) {
    console.error("[admin/cod] RPC/query failed:", {
      report: reportResult.error?.message,
      unhanded: unhandedResult.error?.message,
      areas: areasResult.error?.message,
    });
    throw new Error("Unable to load COD cash operations.");
  }

  const rows = (Array.isArray(reportResult.data) ? reportResult.data : []) as CodReportRow[];
  const totalCount = rows[0]?.total_count ?? 0;
  const hasNextPage = requestedPage * pageSize < totalCount;
  const unhanded = (Array.isArray(unhandedResult.data) ? unhandedResult.data : []) as UnhandedCollection[];
  const areas = (areasResult.data ?? []) as AreaRow[];
  const staffOptions = [...new Map(
    rows.filter((row) => row.staff_id).map((row) => [row.staff_id!, { id: row.staff_id!, name: row.staff_name }]),
  ).values()];

  const collectionStats = {
    delivered: totalCount,
    unrecorded: rows.filter((row) => row.collection_status === "not_recorded").length,
    disputed: rows.filter((row) => ["disputed", "rejected"].includes(row.collection_status)).length,
    verified: rows.filter((row) => row.collection_status === "verified").length,
    unhanded: unhanded.length,
  };

  const handoverBatches = [...new Map(
    rows.filter((row) => row.handover_id).map((row) => [row.handover_id!, row]),
  ).values()];

  const groups = new Map<string, {
    date: string;
    areaId: string;
    areaName: string;
    slotId: string;
    slotName: string;
    items: UnhandedCollection[];
  }>();
  for (const item of unhanded) {
    const key = [item.business_date, item.service_area_id, item.delivery_slot_id].join("|");
    const group = groups.get(key) ?? {
      date: item.business_date,
      areaId: item.service_area_id,
      areaName: item.service_area_name,
      slotId: item.delivery_slot_id,
      slotName: item.delivery_slot,
      items: [],
    };
    group.items.push(item);
    groups.set(key, group);
  }

  const notice = param(params, "notice");
  const error = param(params, "error");

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-7xl">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
              Dairybuy operations
            </p>
            <h1 className="mt-2 text-3xl font-bold text-[#141923]">COD & cash reconciliation</h1>
            <p className="mt-2 max-w-3xl text-sm text-[#4D596B]">
              Review delivered one-time COD collections, reconcile discrepancies and record cash handovers.
              Cash handover acceptance is separate from COD payment verification.
            </p>
          </div>
          <Link href="/admin/orders" className="text-sm font-semibold text-[#0284C7] underline">
            Open order queue
          </Link>
        </div>

        {notice ? (
          <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
            {notice.replaceAll("_", " ")}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
            {error}
          </p>
        ) : null}
        {invalidDateFilter ? (
          <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Invalid calendar date filter. Showing the default Kolkata date range instead.</p>
        ) : null}
        {invalidFilter ? (
          <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">Invalid service area or operator filter. Showing all matching records instead.</p>
        ) : null}
        {!validRange ? (
          <p role="alert" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            Date range must be valid and no longer than 367 days. Showing the latest 31 days instead.
          </p>
        ) : null}

        <section aria-label="COD cash summary" className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
          {[
            ["Delivered COD orders", collectionStats.delivered],
            ["Collection not recorded", collectionStats.unrecorded],
            ["Disputed / rejected", collectionStats.disputed],
            ["Verified collections", collectionStats.verified],
            ["Unhanded collections", collectionStats.unhanded],
          ].map(([label, value]) => (
            <div key={label} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <p className="text-xs font-medium text-[#64748B]">{label}</p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-[#141923]">{value}</p>
            </div>
          ))}
        </section>

        <form method="get" className="mb-6 grid gap-3 rounded-2xl border border-[#E2E8F0] bg-[#F0F9FF]/50 p-4 sm:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1 text-xs font-semibold text-[#141923]">
            From (Kolkata business date)
            <input type="date" name="from" defaultValue={reportFrom} className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#141923]">
            To
            <input type="date" name="to" defaultValue={reportTo} className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#141923]">
            Service area
            <select name="area" defaultValue={areaFilter} className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal">
              <option value="">All service areas</option>
              {areas.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-xs font-semibold text-[#141923]">
            Cash operator
            <select name="staff" defaultValue={staffFilter} className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal">
              <option value="">All operators</option>
              {staffOptions.map((staff) => <option key={staff.id} value={staff.id}>{staff.name}</option>)}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button type="submit" className="min-h-11 flex-1 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white hover:bg-[#0369A1]">Apply</button>
            <Link href="/admin/cod" className="inline-flex min-h-11 items-center rounded-xl border border-[#E2E8F0] bg-white px-4 text-sm font-semibold text-[#141923] no-underline">Reset</Link>
          </div>
        </form>

        <section className="mb-8">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="text-xl font-bold text-[#141923]">Unhanded cash collections</h2>
              <p className="mt-1 text-sm text-[#64748B]">Only collections recorded by the signed-in Primary Admin appear here. Submit one batch per date, slot and service area.</p>
            </div>
          </div>
          {groups.size === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 text-sm text-[#64748B]">
              No unhanded COD collections are assigned to the current Primary Admin.
            </div>
          ) : (
            <div className="grid gap-4">
              {[...groups.entries()].map(([key, group]) => {
                const expected = group.items.reduce((sum, item) => sum + item.amount_collected_paise, 0);
                return (
                  <form key={key} action={submitCashHandoverAction} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                    <input type="hidden" name="idempotencyKey" value={randomUUID()} />
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="font-bold text-[#141923]">{group.date} · {group.slotName}</h3>
                        <p className="text-xs text-[#64748B]">{group.areaName} · {group.items.length} collection(s)</p>
                      </div>
                      <p className="text-sm font-bold tabular-nums text-[#141923]">Expected {formatInr(expected)}</p>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {group.items.map((item) => (
                        <label key={item.collection_id} className="flex min-h-11 items-center gap-3 rounded-xl border border-[#E2E8F0] px-3 py-2 text-sm">
                          <input type="checkbox" name="collectionIds" value={item.collection_id} defaultChecked className="size-4 accent-[#0284C7]" />
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold text-[#141923]">{item.order_number}</span>
                            <span className="block text-xs text-[#64748B]">{statusLabel(item.collection_status)}</span>
                          </span>
                          <span className="font-semibold tabular-nums">{formatInr(item.amount_collected_paise)}</span>
                        </label>
                      ))}
                    </div>
                    <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                      <label className="grid gap-1 text-xs font-semibold text-[#141923]">
                        Cash physically received (₹)
                        <input name="receivedAmountRupees" inputMode="decimal" type="number" min="0" step="0.01" defaultValue={(expected / 100).toFixed(2)} required className="min-h-11 rounded-xl border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
                      </label>
                      <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-5 text-sm font-semibold text-white hover:bg-[#0369A1]">
                        Submit handover
                      </button>
                    </div>
                    <p className="mt-2 text-xs text-[#64748B]">A mismatch is sent for review. Submission does not capture or settle any COD payment.</p>
                  </form>
                );
              })}
            </div>
          )}
        </section>

        <section className="mb-8">
          <h2 className="mb-3 text-xl font-bold text-[#141923]">Cash handover batches</h2>
          {handoverBatches.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5 text-sm text-[#64748B]">No handover batches in this report period.</div>
          ) : (
            <div className="grid gap-3">
              {handoverBatches.map((batch) => (
                <div key={batch.handover_id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-bold text-[#141923]">{batch.handover_number}</h3>
                      <p className="mt-1 text-xs text-[#64748B]">{batch.business_date} · {batch.service_area_name} · {batch.delivery_slot}</p>
                      <p className="mt-2 text-sm text-[#334155]">Expected {formatInr(batch.handover_expected_paise)} · Received {formatInr(batch.handover_received_paise)}</p>
                    </div>
                    <span className="rounded-full border border-[#CBD5E1] px-3 py-1 text-xs font-semibold capitalize text-[#334155]">{statusLabel(batch.handover_status)}</span>
                  </div>
                  {batch.handover_status === "submitted" ? (
                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <form action={reviewCashHandoverAction} className="grid gap-2 rounded-xl bg-[#F8FAFC] p-3">
                        <input type="hidden" name="handoverId" value={batch.handover_id!} />
                        <input type="hidden" name="decision" value="accept" />
                        <p className="text-xs text-[#64748B]">Accept only when received cash exactly matches expected.</p>
                        <button type="submit" className="min-h-10 rounded-lg bg-emerald-700 px-3 text-sm font-semibold text-white">Accept exact handover</button>
                      </form>
                      <form action={reviewCashHandoverAction} className="grid gap-2 rounded-xl bg-[#F8FAFC] p-3">
                        <input type="hidden" name="handoverId" value={batch.handover_id!} />
                        <input type="hidden" name="decision" value="dispute" />
                        <label className="grid gap-1 text-xs font-semibold text-[#141923]">Dispute reason
                          <input name="reviewNote" minLength={5} maxLength={500} required className="min-h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
                        </label>
                        <button type="submit" className="min-h-10 rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-900">Dispute handover</button>
                      </form>
                    </div>
                  ) : null}
                  {batch.handover_status === "disputed" ? (
                    <form action={correctCashHandoverAction} className="mt-4 grid gap-3 rounded-xl bg-amber-50/60 p-3 sm:grid-cols-3">
                      <input type="hidden" name="handoverId" value={batch.handover_id!} />
                      <label className="grid gap-1 text-xs font-semibold text-[#141923]">Recounted cash (₹)
                        <input name="correctedReceivedAmountRupees" type="number" min="0" step="0.01" defaultValue={((batch.handover_received_paise ?? 0) / 100).toFixed(2)} required className="min-h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-[#141923]">Reason
                        <input name="reason" minLength={5} maxLength={500} required className="min-h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
                      </label>
                      <label className="grid gap-1 text-xs font-semibold text-[#141923]">Evidence reference (optional)
                        <input name="evidenceReference" maxLength={200} className="min-h-10 rounded-lg border border-[#CBD5E1] bg-white px-3 text-sm font-normal" />
                      </label>
                      <button type="submit" className="min-h-10 rounded-lg bg-[#0284C7] px-4 text-sm font-semibold text-white sm:col-span-3">Save recount and resubmit</button>
                    </form>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </section>

        <section>
          <h2 className="mb-3 text-xl font-bold text-[#141923]">Delivered COD collection report</h2>
          <p className="mb-3 text-xs text-[#64748B]">Kolkata delivery date · {reportFrom} to {reportTo} · {totalCount} total order(s) · Page {requestedPage}</p>
          {rows.length === 0 ? (
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-6 text-sm text-[#64748B]">No delivered one-time COD orders match these filters.</div>
          ) : (
            <div className="grid gap-3">
              {rows.map((row) => (
                <article key={row.order_id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <Link href={`/admin/cod/${row.order_id}`} className="font-bold text-[#0284C7] underline">{row.order_number}</Link>
                      <p className="mt-1 text-xs text-[#64748B]">{row.business_date} · {row.service_area_name} · {row.delivery_slot}</p>
                      <p className="mt-1 text-xs text-[#64748B]">Operator: {row.staff_name || "Not recorded"}</p>
                    </div>
                    <span className="rounded-full border border-[#CBD5E1] px-3 py-1 text-xs font-semibold capitalize text-[#334155]">{statusLabel(row.collection_status)}</span>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div><p className="text-xs text-[#64748B]">Order total</p><p className="mt-1 font-bold tabular-nums">{formatInr(row.order_total_paise)}</p></div>
                    <div><p className="text-xs text-[#64748B]">Cash recorded</p><p className="mt-1 font-bold tabular-nums">{formatInr(row.amount_collected_paise)}</p></div>
                    <div><p className="text-xs text-[#64748B]">Variance</p><p className={`mt-1 font-bold tabular-nums ${row.variance_paise === 0 ? "text-emerald-700" : "text-amber-700"}`}>{formatInr(row.variance_paise)}</p></div>
                    <div><p className="text-xs text-[#64748B]">Handover</p><p className="mt-1 font-semibold capitalize">{statusLabel(row.handover_status)}</p></div>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[#64748B]">COD payment: {row.collection_status === "verified" ? "captured after verification" : "pending until exact verification"}</p>
                    <Link href={`/admin/cod/${row.order_id}`} className="text-sm font-semibold text-[#0284C7] underline">Review collection</Link>
                  </div>
                </article>
              ))}
            </div>
          )}
          <nav aria-label="COD report pagination" className="mt-5 flex items-center justify-between gap-3">
            {requestedPage > 1 ? (
              <Link href={reportHref(params, requestedPage - 1)} className="min-h-10 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-semibold text-[#141923] no-underline">Previous</Link>
            ) : <span />}
            <span className="text-xs text-[#64748B]">Showing {totalCount === 0 ? 0 : reportOffset + 1}–{Math.min(reportOffset + rows.length, totalCount)} of {totalCount}</span>
            {hasNextPage ? (
              <Link href={reportHref(params, requestedPage + 1)} className="min-h-10 rounded-xl border border-[#E2E8F0] bg-white px-4 py-2 text-sm font-semibold text-[#141923] no-underline">Next</Link>
            ) : <span />}
          </nav>
        </section>
      </Container>
    </main>
  );
}
