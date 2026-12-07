import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { CheckoutClient } from "@/components/checkout/CheckoutClient";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CheckoutPage() {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/checkout");
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) redirect("/login?next=/checkout");

  const { data: profileData } = await supabase
    .from("profiles")
    .select("full_name,email,phone")
    .eq("id", user.id)
    .maybeSingle();
  const customer = {
    fullName: profileData?.full_name ?? "",
    email: profileData?.email ?? user.email ?? "",
    phone: profileData?.phone ?? "",
  };

  const { data: wallet } = await supabase.from("customer_wallet_accounts")
    .select("balance_paise").eq("customer_id", user.id).maybeSingle();

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-6xl">
        <div className="mb-7">
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">
            Almost there
          </p>
          <h1 className="mt-2 text-3xl font-bold text-[#141923] sm:text-4xl">
            Complete your order
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#4D596B]">
            Choose where and when you want your dairy essentials delivered. Your final price is checked securely before the order is placed.
          </p>
        </div>
        <CheckoutClient customer={customer} initialWalletBalance={wallet?.balance_paise ?? 0} />
      </Container>
    </main>
  );
}
