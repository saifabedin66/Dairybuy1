import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { VendorRateForm } from "./VendorRateForm";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function inr(paise: number | null) {
  if (paise === null) return "—";
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(paise / 100);
}
function date(value: string | null) {
  if (!value) return "Open-ended";
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(new Date(value));
}

export default async function AdminPricingPage() {
  const { supabase } = await requireAdmin();
  const [priceResult, vendorResult, variantResult, productResult] = await Promise.all([
    supabase.from("vendor_prices").select("id,vendor_id,product_variant_id,milk_type,price_per_delivery_paise,plan_7_day_paise,plan_30_day_paise,delivery_fee_paise,total_customer_delivery_paise,effective_from,effective_to,is_current").order("effective_from", { ascending: false }),
    supabase.from("vendors").select("id,name,vendor_type,is_approved"),
    supabase.from("product_variants").select("id,product_id,variant_name,pack_size,unit_quantity").eq("is_orderable", true),
    supabase.from("products").select("id,name,product_type"),
  ]);
  if (priceResult.error || vendorResult.error || variantResult.error || productResult.error) {
    console.error("[admin/pricing] Query failed", {
      prices: priceResult.error?.code, vendors: vendorResult.error?.code,
      variants: variantResult.error?.code, products: productResult.error?.code,
    });
    throw new Error("Unable to load vendor pricing history.");
  }

  const prices = priceResult.data ?? [];
  const vendors = new Map((vendorResult.data ?? []).map((v) => [v.id, v.name]));
  const variants = new Map((variantResult.data ?? []).map((v) => [v.id, v]));
  const products = new Map((productResult.data ?? []).map((p) => [p.id, p.name]));
  const current = prices.filter((p) => p.is_current && p.effective_to === null);
  const scheduled = prices.filter((p) => !p.is_current && new Date(p.effective_from).getTime() > Date.now());

  return (
    <main className="min-h-[70vh] bg-slate-50 py-8">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Vendor pricing</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">Current and historical supplier rates, customer-facing delivery totals and effective dates.</p>
          </div>
          <Link href="/admin/vendors" className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-sky-800 no-underline">Back to vendors</Link>
        </header>

        <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">All rate versions</p><p className="mt-1 text-2xl font-bold tabular-nums">{prices.length}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Current rates</p><p className="mt-1 text-2xl font-bold tabular-nums">{current.length}</p></div>
          <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">Future-dated versions</p><p className="mt-1 text-2xl font-bold tabular-nums">{scheduled.length}</p></div>
        </section>

        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-6 text-amber-950">
          <strong>Future-dated scheduling is not enabled.</strong> Rates can be applied immediately through the audited database function. The previous rate is retained in history. Automatic future activation needs a scheduler and is deliberately not simulated by the Admin UI.
        </div>

        <div className="mb-5 rounded-xl border border-sky-100 bg-sky-50 p-4 text-sm leading-6 text-sky-950">
          Customer price preview uses the stored final per-delivery rate with FREE delivery. The current approved policy is FREE delivery: active milk price rows must keep delivery_fee_paise = 0 and total_customer_delivery_paise = price_per_delivery_paise. Historical non-zero fees remain history only. The 30-day quote applies the approved ₹60 promotion.
        </div>
        <section className="mb-6">
          <VendorRateForm
            vendors={(vendorResult.data ?? []).filter((vendor) => vendor.is_approved).map((vendor) => ({ id: vendor.id, name: vendor.name, vendor_type: vendor.vendor_type }))}
            variants={(variantResult.data ?? []).map((variant) => ({
              ...variant,
              product_type: productResult.data?.find((product) => product.id === variant.product_id)?.product_type ?? "",
            }))}
          />
        </section>

        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[1120px] text-left text-sm">
            <thead className="bg-slate-100 text-xs text-slate-600">
              <tr><th className="px-3 py-3">Vendor / SKU</th><th className="px-3 py-3">Type</th><th className="px-3 py-3 text-right">Base / delivery</th><th className="px-3 py-3 text-right">Delivery fee</th><th className="px-3 py-3 text-right">Customer / delivery</th><th className="px-3 py-3 text-right">7-day plan</th><th className="px-3 py-3 text-right">30-day plan</th><th className="px-3 py-3">Effective</th><th className="px-3 py-3">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {prices.map((price) => {
                const variant = variants.get(price.product_variant_id);
                const productName = variant ? products.get(variant.product_id) : "Unknown product";
                const isCurrent = price.is_current && price.effective_to === null;
                return <tr key={price.id}>
                  <td className="px-3 py-3"><p className="font-semibold text-slate-900">{vendors.get(price.vendor_id) ?? price.vendor_id}</p><p className="mt-1 text-xs text-slate-500">{productName} · {variant?.variant_name ?? price.product_variant_id} · {variant?.pack_size ?? ""}</p></td>
                  <td className="px-3 py-3 capitalize">{price.milk_type}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{inr(price.price_per_delivery_paise)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{inr(price.delivery_fee_paise)}</td>
                  <td className="px-3 py-3 text-right font-semibold tabular-nums">{inr(price.total_customer_delivery_paise)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{inr(price.plan_7_day_paise)}</td>
                  <td className="px-3 py-3 text-right tabular-nums">{inr(price.plan_30_day_paise)}</td>
                  <td className="px-3 py-3 text-xs"><p>From {date(price.effective_from)}</p><p className="mt-1 text-slate-500">To {date(price.effective_to)}</p></td>
                  <td className="px-3 py-3">{isCurrent ? <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-800">Current</span> : <span className="rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold text-slate-600">Historical / scheduled</span>}</td>
                </tr>;
              })}
              {!prices.length ? <tr><td colSpan={9} className="px-4 py-8 text-center text-slate-500">No vendor price rows found.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Container>
    </main>
  );
}
