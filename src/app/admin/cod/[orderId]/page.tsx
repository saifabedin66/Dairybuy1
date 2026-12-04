import Link from "next/link";
import { notFound } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import {
  recordCodCashCollectionAction,
  resolveCodCollectionDiscrepancyAction,
  reviewCodCashCollectionAction,
} from "../actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

type CodRpc = (
  name: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message?: string; code?: string } | null }>;

type OrderRow = {
  id: string;
  order_number: string;
  status: string;
  order_type: string;
  payment_method: string | null;
  payment_status: string;
  total_paise: number;
  delivery_date: string | null;
};

type CollectionRow = {
  collection_id: string;
  order_id: string;
  amount_collected_paise: number;
  collection_status: string;
  collected_by_staff_id: string;
  collected_at: string;
  receipt_reference: string | null;
  collection_notes: string | null;
  verified_by_manager_id: string | null;
  verified_at: string | null;
  rejected_by_manager_id: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
};

function formatInr(paise: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(paise / 100);
}

function formatDate(value: string | null) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeZone: "Asia/Kolkata",
  }).format(new Date(`${value}T12:00:00+05:30`));
}

export default async function AdminCodOrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ orderId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { orderId } = await params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(orderId)) {
    notFound();
  }

  const { supabase } = await requireAdmin();
  const [{ data: orderData, error: orderError }, collectionResult] = await Promise.all([
    supabase
      .from("orders")
      .select("id,order_number,status,order_type,payment_method,payment_status,total_paise,delivery_date")
      .eq("id", orderId)
      .maybeSingle(),
    (supabase.rpc as unknown as CodRpc).call(supabase, "get_admin_cod_collection", {
      p_order_id: orderId,
    }),
  ]);

  if (orderError || collectionResult.error) {
    console.error("[admin/cod/detail] Load failed:", {
      order: orderError?.message,
      collection: collectionResult.error?.message,
    });
    throw new Error("Unable to load this COD collection.");
  }

  const order = orderData as OrderRow | null;
  if (!order || order.order_type !== "one_time" || order.payment_method !== "cod" || order.status !== "delivered") {
    notFound();
  }

  const collectionRows = (Array.isArray(collectionResult.data) ? collectionResult.data : []) as CollectionRow[];
  const collection = collectionRows[0] ?? null;
  const query = await searchParams;
  const notice = typeof query["notice"] === "string" ? query["notice"] : "";
  const error = typeof query["error"] === "string" ? query["error"] : "";
  const canReview = collection?.collection_status === "collected";
  const canCorrect = collection && ["disputed", "rejected"].includes(collection.collection_status);

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-4xl">
        <div className="mb-6">
          <Link href="/admin/cod" className="text-sm font-semibold text-[#0284C7] underline">← Back to COD & cash</Link>
          <p className="mt-5 text-xs font-semibold tracking-wider text-[#0284C7] uppercase">COD collection review</p>
          <h1 className="mt-2 text-3xl font-bold text-[#141923]">{order.order_number}</h1>
          <p className="mt-2 text-sm text-[#64748B]">Delivered on {formatDate(order.delivery_date)} · Primary Admin only</p>
        </div>

        {notice ? <p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{notice.replaceAll("_", " ")}</p> : null}
        {error ? <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{error}</p> : null}

        <section className="mb-6 grid gap-3 rounded-2xl border border-[#E2E8F0] bg-white p-5 sm:grid-cols-3">
          <div><p className="text-xs text-[#64748B]">Authoritative order total</p><p className="mt-1 text-xl font-bold tabular-nums">{formatInr(order.total_paise)}</p></div>
          <div><p className="text-xs text-[#64748B]">COD payment status</p><p className="mt-1 text-xl font-bold capitalize">{order.payment_status}</p></div>
          <div><p className="text-xs text-[#64748B]">Collection status</p><p className="mt-1 text-xl font-bold capitalize">{collection?.collection_status.replaceAll("_", " ") ?? "Not recorded"}</p></div>
        </section>

        {!collection ? (
          <section className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-xl font-bold text-[#141923]">Record cash received</h2>
            <p className="mt-1 text-sm text-[#64748B]">Record the actual amount received from the customer. An exact match becomes collected; any variance is marked disputed. Payment remains pending until separately verified.</p>
            <form action={recordCodCashCollectionAction} className="mt-5 grid gap-4">
              <input type="hidden" name="orderId" value={order.id} />
              <label className="grid gap-1 text-sm font-semibold text-[#141923]">Cash received (₹)
                <input name="amountRupees" type="number" inputMode="decimal" min="0.01" step="0.01" required className="min-h-12 rounded-xl border border-[#CBD5E1] bg-white px-3 font-normal" />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-[#141923]">Receipt reference (optional)
                <input name="receiptReference" maxLength={120} className="min-h-12 rounded-xl border border-[#CBD5E1] bg-white px-3 font-normal" />
              </label>
              <label className="grid gap-1 text-sm font-semibold text-[#141923]">Collection notes (optional)
                <textarea name="collectionNotes" maxLength={500} rows={3} className="rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 font-normal" />
              </label>
              <button type="submit" className="min-h-12 rounded-xl bg-[#0284C7] px-5 text-sm font-semibold text-white hover:bg-[#0369A1]">Record COD cash</button>
            </form>
          </section>
        ) : (
          <section className="grid gap-5">
            <div className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
              <h2 className="text-xl font-bold text-[#141923]">Collection record</h2>
              <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                <div><dt className="text-xs text-[#64748B]">Amount recorded</dt><dd className="mt-1 font-bold tabular-nums">{formatInr(collection.amount_collected_paise)}</dd></div>
                <div><dt className="text-xs text-[#64748B]">Variance vs order total</dt><dd className="mt-1 font-bold tabular-nums">{formatInr(collection.amount_collected_paise - order.total_paise)}</dd></div>
                <div><dt className="text-xs text-[#64748B]">Collected at</dt><dd className="mt-1 text-sm">{new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(collection.collected_at))}</dd></div>
                <div><dt className="text-xs text-[#64748B]">Operator ID</dt><dd className="mt-1 break-all text-xs">{collection.collected_by_staff_id}</dd></div>
                <div><dt className="text-xs text-[#64748B]">Receipt reference</dt><dd className="mt-1 text-sm">{collection.receipt_reference || "—"}</dd></div>
                <div><dt className="text-xs text-[#64748B]">Collection notes</dt><dd className="mt-1 text-sm">{collection.collection_notes || "—"}</dd></div>
                {collection.rejection_reason ? <div className="sm:col-span-2"><dt className="text-xs text-[#64748B]">Rejection reason</dt><dd className="mt-1 text-sm">{collection.rejection_reason}</dd></div> : null}
              </dl>
            </div>

            {canReview ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <form action={reviewCodCashCollectionAction} className="rounded-2xl border border-emerald-200 bg-white p-5">
                  <input type="hidden" name="orderId" value={order.id} />
                  <input type="hidden" name="decision" value="verify" />
                  <h3 className="font-bold text-[#141923]">Verify exact cash</h3>
                  <p className="mt-1 text-sm text-[#64748B]">Only an exact match can capture the pending COD payment.</p>
                  <button type="submit" className="mt-4 min-h-11 w-full rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white">Verify & capture payment</button>
                </form>
                <form action={reviewCodCashCollectionAction} className="rounded-2xl border border-rose-200 bg-white p-5">
                  <input type="hidden" name="orderId" value={order.id} />
                  <input type="hidden" name="decision" value="reject" />
                  <h3 className="font-bold text-[#141923]">Reject collection record</h3>
                  <label className="mt-2 grid gap-1 text-xs font-semibold text-[#141923]">Reason (5–500 characters)
                    <textarea name="reviewNote" minLength={5} maxLength={500} required rows={3} className="rounded-xl border border-[#CBD5E1] px-3 py-2 text-sm font-normal" />
                  </label>
                  <button type="submit" className="mt-3 min-h-11 w-full rounded-xl border border-rose-300 bg-rose-50 px-4 text-sm font-semibold text-rose-900">Reject · keep payment pending</button>
                </form>
              </div>
            ) : null}

            {canCorrect ? (
              <form action={resolveCodCollectionDiscrepancyAction} className="rounded-2xl border border-amber-200 bg-white p-5">
                <input type="hidden" name="orderId" value={order.id} />
                <h3 className="text-xl font-bold text-[#141923]">Resolve collection discrepancy</h3>
                <p className="mt-1 text-sm text-[#64748B]">Corrections are append-only and require a reason. If corrected cash exactly matches the order total, the RPC verifies the collection and captures the COD payment in the same transaction.</p>
                <div className="mt-4 grid gap-3 sm:grid-cols-3">
                  <label className="grid gap-1 text-xs font-semibold text-[#141923]">Corrected cash (₹)
                    <input name="correctedAmountRupees" type="number" min="0.01" step="0.01" defaultValue={(collection.amount_collected_paise / 100).toFixed(2)} required className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-sm font-normal" />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#141923]">Reason
                    <input name="reason" minLength={5} maxLength={500} required className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-sm font-normal" />
                  </label>
                  <label className="grid gap-1 text-xs font-semibold text-[#141923]">Evidence reference (optional)
                    <input name="evidenceReference" maxLength={200} className="min-h-11 rounded-xl border border-[#CBD5E1] px-3 text-sm font-normal" />
                  </label>
                </div>
                <button type="submit" className="mt-4 min-h-11 rounded-xl bg-[#0284C7] px-5 text-sm font-semibold text-white">Save discrepancy adjustment</button>
              </form>
            ) : null}

            {collection.collection_status === "verified" ? (
              <p className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
                This collection is verified. COD payment was captured only after the exact amount was verified.
              </p>
            ) : null}
            {collection.collection_status === "rejected" ? (
              <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                This collection was rejected. The COD payment remains pending until a valid discrepancy correction is verified.
              </p>
            ) : null}
          </section>
        )}
      </Container>
    </main>
  );
}
