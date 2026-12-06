import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { reviewSubscriptionRefundAction } from "./actions";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function money(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
}

export default async function AdminSubscriptionRefundsPage({ searchParams }: PageProps<"/admin/subscription-refunds">) {
  const query = await searchParams;
  const { supabase } = await requireAdmin();
  const { data: requests, error } = await supabase.from("subscription_refund_requests")
    .select("id,subscription_id,customer_id,requested_amount_paise,eligible_amount_paise,status,customer_reason,created_at")
    .order("created_at", { ascending: false }).limit(100);
  if (error) throw new Error("Unable to load subscription refund requests.");
  const rows = requests ?? [];
  const subscriptionIds = [...new Set(rows.map((row) => row.subscription_id))];
  const customerIds = [...new Set(rows.map((row) => row.customer_id))];
  const [subsResult, profilesResult] = await Promise.all([
    subscriptionIds.length ? supabase.from("subscriptions").select("id,subscription_number").in("id", subscriptionIds) : Promise.resolve({ data: [], error: null }),
    customerIds.length ? supabase.from("profiles").select("id,full_name,email,phone").in("id", customerIds) : Promise.resolve({ data: [], error: null }),
  ]);
  if (subsResult.error || profilesResult.error) throw new Error("Unable to load refund request references.");
  const subById = new Map((subsResult.data ?? []).map((row) => [row.id, row]));
  const profileById = new Map((profilesResult.data ?? []).map((row) => [row.id, row]));
  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-5xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold text-[#141923]">Subscription refunds</h1>
            <p className="mt-2 text-sm text-[#64748B]">Review customer requests. Approval credits the exact approved amount to the non-withdrawable Dairybuy wallet.</p>
          </div>
          <Link href="/admin/subscription-deliveries" className="text-sm font-semibold text-[#0284C7] underline">Subscription deliveries</Link>
        </div>
        {query["result"] === "success" ? <p role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">Refund decision saved.</p> : null}
        {query["result"] && query["result"] !== "success" ? <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">Could not save this decision. Refresh and verify the request state.</p> : null}
        <div className="mt-6 space-y-4">
          {rows.length ? rows.map((request) => {
            const subscription = subById.get(request.subscription_id);
            const customer = profileById.get(request.customer_id);
            return (
              <article key={request.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-[#141923]">{subscription?.subscription_number ?? request.subscription_id}</h2>
                    <p className="mt-1 text-sm text-[#4D596B]">{customer?.full_name ?? "Customer"} · {customer?.email ?? request.customer_id} {customer?.phone ? "· " + customer.phone : ""}</p>
                    <p className="mt-1 text-xs text-[#64748B]">Requested {new Date(request.created_at).toLocaleString("en-IN")} · {request.status}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-[#64748B]">Requested amount</p>
                    <p className="text-xl font-bold text-[#141923]">{money(request.requested_amount_paise)}</p>
                    <p className="text-xs text-[#64748B]">Eligible at request: {money(request.eligible_amount_paise)}</p>
                  </div>
                </div>
                {request.customer_reason ? <p className="mt-3 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{request.customer_reason}</p> : null}
                {request.status === "pending" ? (
                  <form action={reviewSubscriptionRefundAction} className="mt-4 grid gap-3 border-t border-[#E2E8F0] pt-4">
                    <input type="hidden" name="refund_request_id" value={request.id} />
                    <label className="grid gap-1 text-sm font-semibold text-[#141923]">Decision note
                      <textarea name="decision_reason" required maxLength={500} rows={2} className="rounded-xl border border-[#CBD5E1] p-3 font-normal" placeholder="Reason for approving or rejecting this request" />
                    </label>
                    <div className="flex flex-wrap gap-2">
                      <button name="decision" value="approve" type="submit" className="min-h-11 rounded-xl bg-[#0284C7] px-4 text-sm font-semibold text-white">Approve & credit wallet</button>
                      <button name="decision" value="reject" type="submit" className="min-h-11 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-semibold text-rose-800">Reject request</button>
                    </div>
                  </form>
                ) : <p className="mt-3 text-sm font-semibold text-[#64748B]">Reviewed: {request.status}</p>}
              </article>
            );
          }) : <section className="rounded-2xl border border-[#E2E8F0] bg-white p-8 text-center"><h2 className="font-bold text-[#141923]">No refund requests yet</h2><p className="mt-2 text-sm text-[#64748B]">Customer requests will appear here after they cancel eligible prepaid delivery days.</p></section>}
        </div>
      </Container>
    </main>
  );
}
