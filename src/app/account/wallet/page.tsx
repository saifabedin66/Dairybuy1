import Link from "next/link";
import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function money(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
}

export default async function CustomerWalletPage() {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/account/wallet");
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) redirect("/login?next=/account/wallet");

  const [accountResult, transactionsResult] = await Promise.all([
    supabase.from("customer_wallet_accounts").select("balance_paise").eq("customer_id", user.id).maybeSingle(),
    supabase.from("customer_wallet_transactions")
      .select("id,direction,amount_paise,source_type,description,created_at")
      .eq("customer_id", user.id).order("created_at", { ascending: false }).limit(100),
  ]);
  if (accountResult.error || transactionsResult.error) {
    console.error("[wallet:customer-page] query failed", {
      accountCode: accountResult.error?.code,
      accountMessage: accountResult.error?.message,
      transactionsCode: transactionsResult.error?.code,
      transactionsMessage: transactionsResult.error?.message,
    });
    throw new Error("Unable to load your Dairybuy wallet.");
  }

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-3xl">
        <a href="/account" className="text-sm font-semibold text-[#0284C7] underline">← Back to account</a>
        <section className="mt-5 rounded-3xl border border-[#BAE6FD] bg-gradient-to-br from-[#F0F9FF] to-white p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-wider text-[#0284C7]">Dairybuy wallet</p>
          <h1 className="mt-2 text-3xl font-bold text-[#141923]">Your wallet balance</h1>
          <p className="mt-4 text-4xl font-bold text-[#0369A1]">{money(accountResult.data?.balance_paise ?? 0)}</p>
          <p className="mt-3 max-w-xl text-sm leading-6 text-[#4D596B]">Approved subscription refunds are credited here after Primary Admin approval. Wallet credits are non-withdrawable and can be used only for future Dairybuy orders.</p>
        </section>
        <section className="mt-5 rounded-2xl border border-[#E2E8F0] bg-white p-5">
          <h2 className="font-bold text-[#141923]">Wallet activity</h2>
          {(transactionsResult.data ?? []).length ? (
            <ul className="mt-3 divide-y divide-[#E2E8F0]">
              {(transactionsResult.data ?? []).map((tx) => (
                <li key={tx.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                  <div>
                    <p className="font-semibold text-[#141923]">{tx.description}</p>
                    <p className="mt-1 text-xs text-[#64748B]">{new Date(tx.created_at).toLocaleString("en-IN")} · {tx.source_type.replaceAll("_", " ")}</p>
                  </div>
                  <p className={tx.direction === "credit" ? "font-bold text-emerald-700" : "font-bold text-[#141923]"}>
                    {tx.direction === "credit" ? "+" : "−"}{money(tx.amount_paise)}
                  </p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-3 text-sm text-[#64748B]">No wallet transactions yet.</p>}
        </section>
      </Container>
    </main>
  );
}
