"use client";

import { useActionState } from "react";
import {
  saveVendorAction,
  saveVendorProductMappingAction,
  type AdminMutationState,
} from "@/app/admin/catalogue/actions";

const initial: AdminMutationState = { success: false, message: "" };
const input = "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const label = "grid gap-1 text-xs font-semibold text-slate-600";

function Status({ state }: { state: AdminMutationState }) {
  return state.message ? <p role="status" className={state.success ? "text-xs text-emerald-700" : "text-xs text-rose-700"}>{state.message}</p> : null;
}
function Save() {
  return <button type="submit" className="min-h-10 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">Save vendor</button>;
}

export function VendorForm({ row }: { row?: {
  id: string; name: string; code: string; vendor_type: string; contact_person: string | null;
  phone: string | null; address: string | null; is_approved: boolean; ordering_enabled: boolean;
} }) {
  const [state, action] = useActionState(saveVendorAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row ? row.name : "Add internal vendor"}</h3>
    {row ? <input type="hidden" name="id" value={row.id} /> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      {!row ? <label className={label}>Vendor ID<input className={input} name="id" required pattern="[a-z0-9-]+" /></label> : <label className={label}>Vendor ID<input className={input} value={row.id} readOnly disabled /></label>}
      <label className={label}>Vendor name<input className={input} name="name" defaultValue={row?.name ?? ""} required maxLength={120} /></label>
      <label className={label}>Code<input className={input} name="code" defaultValue={row?.code ?? ""} required maxLength={40} pattern="[a-z0-9-]+" /></label>
      {row ? <input type="hidden" name="vendor_type" value={row.vendor_type} /> : null}<label className={label}>Vendor type<select className={input} name={row ? undefined : "vendor_type"} defaultValue={row?.vendor_type ?? "milk_vendor"} disabled={Boolean(row)}><option value="milk_vendor">Milk vendor (cow / buffalo)</option><option value="canteen_vendor">Canteen milk vendor</option></select></label>
      <label className={label}>Contact person<input className={input} name="contact_person" defaultValue={row?.contact_person ?? ""} maxLength={120} /></label>
      <label className={label}>Phone<input className={input} name="phone" defaultValue={row?.phone ?? ""} maxLength={30} /></label>
    </div>
    <label className={label}>Address<textarea className={input} name="address" defaultValue={row?.address ?? ""} rows={2} maxLength={500} /></label>
    <div className="flex flex-wrap gap-5">
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_approved" defaultChecked={row?.is_approved ?? false} /> Approved</label>
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="ordering_enabled" defaultChecked={row?.ordering_enabled ?? false} /> Ordering enabled</label>
    </div>
    <p className="text-xs text-slate-500">Ordering can be enabled only after active mappings and current 500 ml + 1 L rates exist.</p>
    <Status state={state} /><Save />
  </form>;
}

export function VendorMappingForm({ row, vendors, products }: { row?: {
  id: string; vendor_id: string; product_id: string; milk_type: "cow" | "buffalo" | "canteen"; is_active: boolean;
}; vendors: Array<{ id: string; name: string; vendor_type: string }>; products: Array<{ id: string; name: string; product_type: string }> }) {
  const [state, action] = useActionState(saveVendorProductMappingAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row ? "Edit vendor mapping" : "Add vendor-product mapping"}</h3>
    {row ? <><input type="hidden" name="id" value={row.id} /><input type="hidden" name="vendor_id" value={row.vendor_id} /><input type="hidden" name="product_id" value={row.product_id} /><input type="hidden" name="milk_type" value={row.milk_type} /></> : null}
    <label className={label}>Vendor<select className={input} name={row ? undefined : "vendor_id"} defaultValue={row?.vendor_id ?? vendors[0]?.id} required disabled={Boolean(row)}>{vendors.map((v) => <option key={v.id} value={v.id}>{v.name} · {v.vendor_type}</option>)}</select></label>
    <label className={label}>Product<select className={input} name={row ? undefined : "product_id"} defaultValue={row?.product_id ?? products[0]?.id} required disabled={Boolean(row)}>{products.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.product_type}</option>)}</select></label>
    <label className={label}>Milk type<select className={input} name={row ? undefined : "milk_type"} defaultValue={row?.milk_type ?? "cow"} disabled={Boolean(row)}><option value="cow">Cow</option><option value="buffalo">Buffalo</option><option value="canteen">Canteen</option></select></label>
    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_active" defaultChecked={row?.is_active ?? true} /> Mapping active</label>
    <Status state={state} />
    <button type="submit" className="min-h-10 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">Save mapping</button>
  </form>;
}
