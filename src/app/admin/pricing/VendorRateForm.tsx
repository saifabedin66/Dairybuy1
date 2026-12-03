"use client";

import { useActionState } from "react";
import { setVendorPriceNowAction, type PricingActionState } from "./actions";

const initial: PricingActionState = { success: false, message: "" };
const field = "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const label = "grid gap-1 text-xs font-semibold text-slate-600";

export function VendorRateForm({
  vendors,
  variants,
}: {
  vendors: Array<{ id: string; name: string; vendor_type: string }>;
  variants: Array<{ id: string; product_id: string; variant_name: string; pack_size: string; unit_quantity: number; product_type: string }>;
}) {
  const [state, action, pending] = useActionState(setVendorPriceNowAction, initial);
  const milkVariants = variants.filter((variant) =>
    variant.product_type === "standard_milk" || variant.product_type === "canteen_milk",
  );
  return (
    <form action={action} className="grid gap-3 rounded-xl border border-sky-200 bg-white p-4">
      <div>
        <h3 className="font-semibold text-slate-900">Apply a new vendor rate now</h3>
        <p className="mt-1 text-xs leading-5 text-slate-500">Values are entered in paise. The database calculates 7-day and 30-day totals and closes the previous rate atomically.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>Vendor<select className={field} name="vendor_id" required defaultValue={vendors[0]?.id}>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.vendor_type}</option>)}</select></label>
        <label className={label}>Milk SKU<select className={field} name="product_variant_id" required defaultValue={milkVariants[0]?.id}>{milkVariants.map((v) => <option key={v.id} value={v.id}>{v.variant_name} · {v.pack_size}</option>)}</select></label>
        <label className={label}>Milk type<select className={field} name="milk_type" defaultValue="cow"><option value="cow">Cow</option><option value="buffalo">Buffalo</option><option value="canteen">Canteen</option></select></label>
        <label className={label}>Base price per delivery (paise)<input className={field} name="price_per_delivery_paise" type="number" min="1" step="1" required placeholder="e.g. 8500 = ₹85" /></label>
        <label className={label}>Delivery fee (paise)<input className={field} name="delivery_fee_paise" type="number" min="0" step="1" required defaultValue="0" placeholder="e.g. 900 = ₹9" /></label>
      </div>
      <p className="text-xs text-slate-500">This action applies immediately. Future-dated scheduling is disabled until a reliable database scheduler is configured.</p>
      {state.message ? <p role="status" className={state.success ? "text-xs text-emerald-700" : "text-xs text-rose-700"}>{state.message}</p> : null}
      <button type="submit" disabled={pending || !vendors.length || !milkVariants.length} className="min-h-10 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800 disabled:opacity-50">{pending ? "Saving rate…" : "Apply rate"}</button>
    </form>
  );
}
