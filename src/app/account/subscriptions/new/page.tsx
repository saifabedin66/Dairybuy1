import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { SubscriptionCheckoutClient } from "@/components/subscriptions/SubscriptionCheckoutClient";
import { getDatabaseMilkCatalogue } from "@/lib/services/vendor-db-service";
import { getDatabaseDeliverySlots } from "@/lib/services/delivery-config-service";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function NewSubscriptionPage() {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/account/subscriptions/new");
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login?next=/account/subscriptions/new");

  const [catalogue, slotsResult, addressesResult] = await Promise.all([
    getDatabaseMilkCatalogue(supabase),
    getDatabaseDeliverySlots(supabase),
    supabase.from("customer_addresses")
      .select("id,address_type,recipient_name,phone,address_line1,address_line2,city,state,pincode,is_default")
      .eq("customer_id", user.id)
      .order("is_default", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);
  if (addressesResult.error) throw new Error("Unable to load your saved addresses.");
  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-4xl">
        <div className="mb-6">
          <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">Daily milk, on your schedule</p>
          <h1 className="mt-2 text-3xl font-bold text-[#141923]">Start a milk subscription</h1>
          <p className="mt-2 text-sm text-[#4D596B]">Choose your milk, delivery quantity, 7 or 30 days, address and delivery window. Dairybuy confirms every price from its database.</p>
        </div>
        <SubscriptionCheckoutClient
          vendors={catalogue.vendors}
          canteen={catalogue.canteen}
          addresses={addressesResult.data ?? []}
          slots={slotsResult}
        />
      </Container>
    </main>
  );
}
