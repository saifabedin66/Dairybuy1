import { randomUUID } from "node:crypto";
import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import {
  cancelVendorSettlementAction,
  rejectVendorCollectionAction,
  reviewVendorCashHandoverAction,
  reviewVendorSettlementAction,
  submitVendorCashHandoverAction,
} from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type Query<T> = PromiseLike<{ data: T[] | null; error: { message?: string } | null }> & {
  order(column: string, options: { ascending: boolean }): Query<T>;
  eq(column: string, value: string): Query<T>;
  in(column: string, values: string[]): Query<T>;
  limit(count: number): Query<T>;
};
type QueryClient = { from<T>(table: string): { select(columns: string): Query<T> } };

type Settlement = {
  id: string; subscription_id: string; subscription_item_id: string; customer_id: string;
  old_vendor_id: string; new_vendor_id: string; effective_from: string; collection_delivery_date: string | null;
  quantity: number; eligible_delivery_count: number; difference_per_delivery_paise: number | string;
  total_difference_paise: number | string; settlement_direction: string; status: string; created_at: string;
};
type Collection = {
  id: string; settlement_id: string; subscription_id: string; delivery_date: string;
  delivery_id: string | null; amount_due_paise: number | string;
  amount_collected_paise: number | string | null; status: string;
  collected_by_staff_id: string | null; idempotency_key: string;
};
type HandoverItem = { collection_id: string };
type Handover = {
  id: string; handover_number: string; business_date: string; staff_id: string;
  expected_amount_paise: number | string; received_amount_paise: number | string; status: string;
};

function money(value: number | string) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value) / 100);
}
function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export default async function AdminSubscriptionVendorSettlementsPage({ searchParams }: PageProps<"/admin/subscription-vendor-settlements">) {
  const query = await searchParams;
  const { supabase } = await requireAdmin();
  const db = supabase as unknown as QueryClient;
  const [settlementsResult, collectionsResult, handoversResult, handoverItemsResult] = await Promise.all([
    db.from<Settlement>("subscription_vendor_change_settlements").select(
      "id,subscription_id,subscription_item_id,customer_id,old_vendor_id,new_vendor_id,effective_from,collection_delivery_date,quantity,eligible_delivery_count,difference_per_delivery_paise,total_difference_paise,settlement_direction,status,created_at"
    ).order("created_at", { ascending: false }).limit(100),
    db.from<Collection>("subscription_vendor_change_collections").select(
      "id,settlement_id,subscription_id,delivery_date,delivery_id,amount_due_paise,amount_collected_paise,status,collected_by_staff_id,idempotency_key"
    ).order("delivery_date", { ascending: false }).limit(500),
    db.from<Handover>("subscription_vendor_change_cash_handovers").select(
      "id,handover_number,business_date,staff_id,expected_amount_paise,received_amount_paise,status"
    ).order("business_date", { ascending: false }).limit(100),
    db.from<HandoverItem>("subscription_vendor_change_cash_handover_items").select(
      "collection_id"
    ).limit(500),
  ]);
  if (settlementsResult.error || collectionsResult.error || handoversResult.error || handoverItemsResult.error) {
    throw new Error("Unable to load subscription vendor settlement records.");
  }
  const settlements = settlementsResult.data ?? [];
  const collections = collectionsResult.data ?? [];
  const handovers = handoversResult.data ?? [];
  const pendingWallet = settlements.filter((row) => row.status === "pending_admin_approval");
  const disputedCollections = collections.filter((row) => row.status === "disputed");
  const pendingCollections = collections.filter((row) => row.status === "pending");
  const submittedHandovers = handovers.filter((row) => row.status === "submitted");
  const handedOverIds = new Set((handoverItemsResult.data ?? []).map((row) => row.collection_id));
  const availableHandoverCollections = collections.filter((row) =>
    row.status === "collected" && row.amount_collected_paise !== null && !handedOverIds.has(row.id)
  );

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold text-[#141923]">Subscription vendor settlements</h1>
            <p className="mt-2 text-sm text-[#64748B]">Review lower-price wallet credits, disputed surcharge collections and dedicated cash handovers. Package COD totals remain unchanged.</p>
          </div>
          <Link href="/admin/subscription-deliveries" className="text-sm font-semibold text-[#0284C7] underline">Subscription deliveries</Link>
        </div>
        {query["result"] === "success" ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">Settlement review saved.</p> : null}
        {query["result"] && query["result"] !== "success" ? <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">Could not save this review. Refresh and verify the record state.</p> : null}

        <section className="mt-7">
          <h2 className="text-xl font-bold text-[#141923]">Wallet credit approvals ({pendingWallet.length})</h2>
          <p className="mt-1 text-sm text-[#64748B]">Approving atomically creates the append-only wallet credit and activates the replacement vendor.</p>
          <div className="mt-3 space-y-3">
            {pendingWallet.length ? pendingWallet.map((row) => (
              <article key={row.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-semibold text-[#141923]">{row.old_vendor_id} → {row.new_vendor_id}</p>
                  <p className="font-bold text-[#0369A1]">{money(Math.abs(Number(row.total_difference_paise)))}</p>
                </div>
                <p className="mt-1 text-xs text-[#64748B]">Subscription {row.subscription_id} · Effective {row.effective_from} · {row.eligible_delivery_count} eligible days · Qty {row.quantity}</p>
                <form action={reviewVendorSettlementAction} className="mt-4 grid gap-3 border-t border-[#E2E8F0] pt-3">
                  <input type="hidden" name="settlementId" value={row.id} />
                  <label className="grid gap-1 text-xs font-semibold text-[#141923]">Decision note
                    <textarea name="reason" minLength={5} maxLength={500} required rows={2} className="rounded-xl border border-[#CBD5E1] p-3 text-sm font-normal" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button name="decision" value="approve" className="min-h-10 rounded-lg bg-[#0284C7] px-4 text-sm font-semibold text-white">Approve & credit wallet</button>
                    <button name="decision" value="reject" className="min-h-10 rounded-lg border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-800">Reject</button>
                  </div>
                </form>
              </article>
            )) : <p className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-sm text-[#64748B]">No pending wallet-credit approvals.</p>}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-bold text-[#141923]">Pending surcharge collections ({pendingCollections.length})</h2>
          <p className="mt-1 text-sm text-[#64748B]">Cancel only when the customer withdraws the request, the subscription is no longer active, or the collection delivery has been missed. Collected/disputed cash cannot be cancelled through this action.</p>
          <div className="mt-3 space-y-3">
            {pendingCollections.length ? pendingCollections.map((row) => (
              <article key={row.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                <p className="font-semibold text-[#141923]">Collection {row.id}</p>
                <p className="mt-1 text-sm text-[#64748B]">Due {money(row.amount_due_paise)} · Delivery {row.delivery_date} · Subscription {row.subscription_id}</p>
                <form action={cancelVendorSettlementAction} className="mt-3 grid gap-2">
                  <input type="hidden" name="settlementId" value={row.settlement_id} />
                  <label className="grid gap-1 text-xs font-semibold text-[#141923]">Cancellation reason
                    <textarea name="reason" minLength={5} maxLength={500} required rows={2} className="rounded-xl border border-[#CBD5E1] p-3 text-sm font-normal" />
                  </label>
                  <button type="submit" className="min-h-10 rounded-lg border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-800">Cancel pending vendor change</button>
                </form>
              </article>
            )) : <p className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-sm text-[#64748B]">No pending surcharge collections.</p>}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-bold text-[#141923]">Disputed surcharge collections ({disputedCollections.length})</h2>
          <div className="mt-3 space-y-3">
            {disputedCollections.length ? disputedCollections.map((row) => (
              <article key={row.id} className="rounded-2xl border border-amber-200 bg-white p-4">
                <p className="font-semibold text-[#141923]">Collection {row.id}</p>
                <p className="mt-1 text-sm text-[#64748B]">Due {money(row.amount_due_paise)} · Received {row.amount_collected_paise === null ? "Not recorded" : money(row.amount_collected_paise)} · Delivery {row.delivery_date}</p>
                <form action={rejectVendorCollectionAction} className="mt-3 grid gap-2">
                  <input type="hidden" name="collectionId" value={row.id} />
                  <label className="grid gap-1 text-xs font-semibold text-[#141923]">Reason to close the disputed request
                    <textarea name="reason" minLength={5} maxLength={500} required rows={2} className="rounded-xl border border-[#CBD5E1] p-3 text-sm font-normal" />
                  </label>
                  <button type="submit" className="min-h-10 rounded-lg border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900">Reject collection & cancel vendor change</button>
                </form>
              </article>
            )) : <p className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-sm text-[#64748B]">No disputed surcharge collections.</p>}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-bold text-[#141923]">Unhanded surcharge cash ({availableHandoverCollections.length})</h2>
          <p className="mt-1 text-sm text-[#64748B]">Select collections for one staff member, delivery date, slot and service area. The database rejects mixed batches and duplicate handovers.</p>
          {availableHandoverCollections.length ? (
            <form action={submitVendorCashHandoverAction} className="mt-3 rounded-2xl border border-[#E2E8F0] bg-white p-4">
              <div className="space-y-2">
                {availableHandoverCollections.map((row) => (
                  <label key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#E2E8F0] p-3 text-sm">
                    <span className="flex min-w-0 items-center gap-3">
                      <input type="checkbox" name="collectionIds" value={row.id} required={false} className="size-4" />
                      <span className="min-w-0">
                        <span className="block font-semibold text-[#141923]">{row.delivery_date} · {row.subscription_id}</span>
                        <span className="block text-xs text-[#64748B]">Staff {row.collected_by_staff_id ?? "Unknown"} · Delivery {row.delivery_id ?? "Unavailable"}</span>
                      </span>
                    </span>
                    <span className="font-bold tabular-nums">{money(row.amount_collected_paise ?? 0)}</span>
                  </label>
                ))}
              </div>
              <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="grid gap-1 text-sm font-semibold text-[#141923]">Total cash physically handed over (₹)
                  <input name="receivedAmountRupees" type="number" min="0" step="0.01" max="90071992547409.91" required className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 font-normal" />
                </label>
                <input type="hidden" name="idempotencyKey" value={randomUUID()} />
                <button type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white">Submit cash handover</button>
              </div>
              <p className="mt-2 text-xs text-[#64748B]">Only selected collected records are included. Expected cash is calculated by the database; any mismatch remains pending review/dispute and does not alter the package COD payment.</p>
            </form>
          ) : <p className="mt-3 rounded-xl border border-[#E2E8F0] bg-white p-4 text-sm text-[#64748B]">No collected surcharge cash is awaiting handover.</p>}
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-bold text-[#141923]">Cash handover reconciliation ({submittedHandovers.length})</h2>
          <div className="mt-3 space-y-3">
            {submittedHandovers.length ? submittedHandovers.map((row) => (
              <article key={row.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-4">
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-semibold text-[#141923]">{row.handover_number}</p>
                  <p className="text-sm font-semibold">{label(row.status)}</p>
                </div>
                <p className="mt-1 text-sm text-[#64748B]">Date {row.business_date} · Staff {row.staff_id}</p>
                <p className="mt-1 text-sm text-[#141923]">Expected {money(row.expected_amount_paise)} · Received {money(row.received_amount_paise)}</p>
                <form action={reviewVendorCashHandoverAction} className="mt-3 grid gap-3 border-t border-[#E2E8F0] pt-3">
                  <input type="hidden" name="handoverId" value={row.id} />
                  <label className="grid gap-1 text-xs font-semibold text-[#141923]">Review / dispute reason (optional for exact acceptance)
                    <input name="reason" maxLength={500} className="min-h-10 rounded-lg border border-[#CBD5E1] px-3 text-sm font-normal" />
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <button name="decision" value="accept" type="submit" disabled={Number(row.expected_amount_paise) !== Number(row.received_amount_paise)} className="min-h-10 rounded-lg bg-[#0284C7] px-4 text-sm font-semibold text-white disabled:opacity-40">Accept exact handover</button>
                    <button name="decision" value="dispute" type="submit" className="min-h-10 rounded-lg border border-amber-300 bg-amber-50 px-4 text-sm font-semibold text-amber-900">Dispute handover</button>
                  </div>
                  <p className="text-xs text-[#64748B]">A dispute requires a reason of at least five characters.</p>
                </form>
              </article>
            )) : <p className="rounded-xl border border-[#E2E8F0] bg-white p-4 text-sm text-[#64748B]">No submitted surcharge handovers awaiting review.</p>}
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-bold text-[#141923]">Recent settlement ledger ({settlements.length})</h2>
          <div className="mt-3 overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="bg-[#F8FAFC] text-xs text-[#64748B]"><tr><th className="p-3">Vendor change</th><th className="p-3">Direction</th><th className="p-3">Amount</th><th className="p-3">Effective</th><th className="p-3">Eligible days</th><th className="p-3">Status</th></tr></thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {settlements.map((row) => <tr key={row.id}><td className="p-3">{row.old_vendor_id} → {row.new_vendor_id}</td><td className="p-3">{label(row.settlement_direction)}</td><td className="p-3">{money(Math.abs(Number(row.total_difference_paise)))}</td><td className="p-3">{row.effective_from}</td><td className="p-3">{row.eligible_delivery_count}</td><td className="p-3">{label(row.status)}</td></tr>)}
                {!settlements.length ? <tr><td colSpan={6} className="p-4 text-center text-[#64748B]">No vendor-change settlements recorded.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      </Container>
    </main>
  );
}
