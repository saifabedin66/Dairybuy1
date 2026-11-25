import Link from "next/link";
import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { createSupabaseServerClient, isServerSupabaseConfigured } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function money(paise: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(paise / 100);
}

function label(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export default async function CustomerSubscriptionsPage() {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/account/subscriptions");
  const supabase = await createSupabaseServerClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) redirect("/login?next=/account/subscriptions");

  const { data: subscriptions, error } = await supabase
    .from("subscriptions")
    .select("id,subscription_number,status,plan_type,start_date,end_date,next_delivery_date,total_paise,delivery_slot_id,created_at")
    .eq("customer_id", user.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw new Error("Unable to load your subscriptions.");

  const rows = subscriptions ?? [];
  const ids = rows.map((subscription) => subscription.id);
  const slotIds = [...new Set(rows.map((subscription) => subscription.delivery_slot_id))];
  const [itemsResult, slotsResult] = await Promise.all([
    ids.length
      ? supabase.from("subscription_items")
          .select("subscription_id,product_variant_id,quantity,quantity_litres,milk_type,vendor_id,price_per_delivery_paise")
          .in("subscription_id", ids)
      : Promise.resolve({ data: [], error: null }),
    slotIds.length
      ? supabase.from("delivery_slots").select("id,label,start_time,end_time").in("id", slotIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (itemsResult.error || slotsResult.error) throw new Error("Unable to load subscription details.");

  const variantIds = [...new Set((itemsResult.data ?? []).map((item) => item.product_variant_id))];
  const { data: variants, error: variantsError } = variantIds.length
    ? await supabase.from("product_variants").select("id,variant_name,brand,pack_size").in("id", variantIds)
    : { data: [], error: null };
  if (variantsError) throw new Error("Unable to load subscription product details.");

  const variantById = new Map((variants ?? []).map((variant) => [variant.id, variant]));
  const slotById = new Map((slotsResult.data ?? []).map((slot) => [slot.id, slot]));
  const itemsBySubscription = new Map<string, typeof itemsResult.data>();
  for (const item of itemsResult.data ?? []) {
    const current = itemsBySubscription.get(item.subscription_id) ?? [];
    itemsBySubscription.set(item.subscription_id, [...current, item]);
  }

  return (
    <main className="db-page py-(--section-y)">
      <Container className="max-w-4xl">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#0284C7] uppercase">Your Dairybuy account</p>
            <h1 className="mt-2 text-3xl font-bold text-[#141923]">My subscriptions</h1>
            <p className="mt-2 text-sm text-[#4D596B]">Your saved subscription records and delivery plan details.</p>
          </div>
          <div className="flex items-center gap-3">
            <Link href="/account/subscriptions/new" className="inline-flex min-h-11 items-center rounded-xl bg-[#0284C7] px-4 py-2 text-sm font-semibold text-white no-underline">Start subscription</Link>
            <Link href="/account" className="text-sm font-semibold text-[#0284C7] underline">Back to account</Link>
          </div>
        </div>

        {rows.length === 0 ? (
          <section className="rounded-3xl border border-[#E2E8F0] bg-[#F0F9FF]/60 p-8 text-center">
            <h2 className="text-xl font-bold text-[#141923]">No subscriptions found</h2>
            <p className="mt-2 text-sm text-[#4D596B]">When an eligible subscription is created, its status and delivery details will appear here.</p>
            <p className="mt-2 text-sm text-[#4D596B]">Choose an approved milk vendor and build your 7-day or 30-day delivery plan.</p>
            <Link href="/account/subscriptions/new" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-[#0284C7] px-5 py-2.5 text-sm font-semibold text-white no-underline">Create subscription</Link>
          </section>
        ) : (
          <ul className="space-y-4">
            {rows.map((subscription) => {
              const slot = slotById.get(subscription.delivery_slot_id);
              const items = itemsBySubscription.get(subscription.id) ?? [];
              return (
                <li key={subscription.id} className="rounded-2xl border border-[#E2E8F0] bg-white p-5 shadow-soft sm:p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-[#4D596B]">Subscription number</p>
                      <p className="mt-1 text-lg font-bold text-[#141923]">{subscription.subscription_number}</p>
                    </div>
                    <span className="rounded-lg bg-[#F0F9FF] px-3 py-1.5 text-xs font-semibold capitalize text-[#0284C7]">{label(subscription.status)}</span>
                  </div>
                  <div className="mt-4 grid gap-3 border-t border-[#E2E8F0] pt-4 text-sm sm:grid-cols-3">
                    <div><p className="text-xs text-[#4D596B]">Plan</p><p className="mt-1 font-semibold text-[#141923]">{label(subscription.plan_type)}</p></div>
                    <div><p className="text-xs text-[#4D596B]">Start date</p><p className="mt-1 font-semibold text-[#141923]">{subscription.start_date}</p></div>
                    <div><p className="text-xs text-[#4D596B]">Next delivery</p><p className="mt-1 font-semibold text-[#141923]">{subscription.next_delivery_date ?? "Not scheduled"}</p></div>
                    <div><p className="text-xs text-[#4D596B]">Delivery window</p><p className="mt-1 font-semibold text-[#141923]">{slot ? slot.label + " · " + slot.start_time.slice(0, 5) + "–" + slot.end_time.slice(0, 5) : "Not available"}</p></div>
                    <div><p className="text-xs text-[#4D596B]">Total plan value</p><p className="mt-1 font-semibold text-[#141923]">{money(subscription.total_paise)}</p></div>
                    <div><p className="text-xs text-[#4D596B]">End date</p><p className="mt-1 font-semibold text-[#141923]">{subscription.end_date ?? "Ongoing"}</p></div>
                  </div>
                  <div className="mt-4 border-t border-[#E2E8F0] pt-4">
                    <p className="text-xs font-semibold text-[#4D596B]">Included products</p>
                    <ul className="mt-2 space-y-1">
                      {items.map((item) => {
                        const variant = variantById.get(item.product_variant_id);
                        return <li key={item.product_variant_id} className="text-sm text-[#141923]">{variant?.brand ? variant.brand + " " : ""}{variant?.variant_name ?? "Dairy product"} · {variant?.pack_size ?? (item.quantity_litres ? item.quantity_litres + " L" : "Pack")} · Qty {item.quantity}</li>;
                      })}
                    </ul>
                  </div>
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <Link href={"/account/subscriptions/" + encodeURIComponent(subscription.id)} className="text-sm font-semibold text-[#0284C7] underline">View subscription details</Link>
                    <span className="text-xs text-[#64748B]">{subscription.status === "pending_payment" ? "Awaiting verified online payment" : "Manage your delivery plan"}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Container>
    </main>
  );
}
