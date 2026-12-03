import Link from "next/link";
import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import { VendorForm, VendorMappingForm } from "./VendorForms";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminVendorsPage() {
  const { supabase } = await requireAdmin();
  const [vendorResult, mappingResult, productResult, priceResult] = await Promise.all([
    supabase.from("vendors").select("id,name,code,vendor_type,contact_person,phone,address,is_approved,ordering_enabled").order("name"),
    supabase.from("vendor_products").select("id,vendor_id,product_id,milk_type,is_active").order("vendor_id"),
    supabase.from("products").select("id,name,product_type").order("name"),
    supabase.from("vendor_prices").select("id,vendor_id,product_variant_id,milk_type,price_per_delivery_paise,delivery_fee_paise,total_customer_delivery_paise,plan_7_day_paise,plan_30_day_paise,is_current,effective_from,effective_to").eq("is_current", true).is("effective_to", null),
  ]);
  if (vendorResult.error || mappingResult.error || productResult.error || priceResult.error) {
    console.error("[admin/vendors] Query failed", {
      vendors: vendorResult.error?.code, mappings: mappingResult.error?.code,
      products: productResult.error?.code, prices: priceResult.error?.code,
    });
    throw new Error("Unable to load vendor management data.");
  }

  const vendors = vendorResult.data ?? [];
  const mappings = mappingResult.data ?? [];
  const products = productResult.data ?? [];
  const currentPrices = priceResult.data ?? [];
  const productById = new Map(products.map((p) => [p.id, p]));

  return (
    <main className="min-h-[70vh] bg-slate-50 py-8">
      <Container className="max-w-7xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Dairybuy · Primary Admin</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Vendor management</h1>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Internal supplier records only. Vendors do not receive login accounts, seller portals or customer-facing access.
            </p>
          </div>
          <Link href="/admin/pricing" className="min-h-10 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-sky-800 no-underline">Open pricing history</Link>
        </header>

        <section className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Vendors", vendors.length],
            ["Approved", vendors.filter((v) => v.is_approved).length],
            ["Ordering enabled", vendors.filter((v) => v.ordering_enabled).length],
            ["Current rate rows", currentPrices.length],
          ].map(([label, count]) => <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{count}</p></div>)}
        </section>

        <section className="mb-8">
          <div className="mb-3"><h2 className="text-xl font-bold text-slate-950">Vendor directory</h2><p className="text-sm text-slate-500">Approval and ordering availability are separate controls.</p></div>
          <div className="grid gap-3 xl:grid-cols-2">
            <VendorForm />
            {vendors.map((row) => <VendorForm key={row.id} row={row} />)}
          </div>
        </section>

        <section>
          <div className="mb-3"><h2 className="text-xl font-bold text-slate-950">Vendor-product mappings</h2><p className="text-sm text-slate-500">Cow/buffalo mappings are restricted to milk vendors; canteen mappings are restricted to the canteen vendor arrangement.</p></div>
          <div className="grid gap-3 xl:grid-cols-2">
            <VendorMappingForm vendors={vendors.map(({ id, name, vendor_type }) => ({ id, name, vendor_type }))} products={products} />
            {mappings.map((row) => <VendorMappingForm key={row.id} row={row} vendors={vendors.map(({ id, name, vendor_type }) => ({ id, name, vendor_type }))} products={products} />)}
          </div>
          <div className="mt-5 overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-slate-100 text-xs text-slate-600"><tr><th className="px-4 py-3">Vendor</th><th className="px-4 py-3">Product</th><th className="px-4 py-3">Milk type</th><th className="px-4 py-3">Status</th></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {mappings.map((row) => <tr key={row.id}><td className="px-4 py-3">{vendors.find((v) => v.id === row.vendor_id)?.name ?? row.vendor_id}</td><td className="px-4 py-3">{productById.get(row.product_id)?.name ?? row.product_id}</td><td className="px-4 py-3 capitalize">{row.milk_type}</td><td className="px-4 py-3">{row.is_active ? "Active" : "Inactive"}</td></tr>)}
                {!mappings.length ? <tr><td colSpan={4} className="px-4 py-5 text-center text-slate-500">No mappings found.</td></tr> : null}
              </tbody>
            </table>
          </div>
        </section>
      </Container>
    </main>
  );
}
