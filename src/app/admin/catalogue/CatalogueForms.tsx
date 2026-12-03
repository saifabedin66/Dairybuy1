"use client";

import { useActionState } from "react";
import {
  addProductImageAction,
  saveCategoryAction,
  saveProductAction,
  saveVariantAction,
  setPrimaryProductImageAction,
  type AdminMutationState,
} from "./actions";

const initial: AdminMutationState = { success: false, message: "" };
const field = "min-h-10 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900";
const label = "grid gap-1 text-xs font-semibold text-slate-600";

function Status({ state }: { state: AdminMutationState }) {
  if (!state.message) return null;
  return <p role="status" className={state.success ? "text-xs text-emerald-700" : "text-xs text-rose-700"}>{state.message}</p>;
}
function SaveButton() {
  return <button className="min-h-10 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800" type="submit">Save changes</button>;
}

export function CategoryForm({ row }: { row?: {
  id: string; name: string; slug: string; description: string | null; display_order: number; is_active: boolean;
} }) {
  const [state, action] = useActionState(saveCategoryAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row ? row.name : "Add category"}</h3>
    {row ? <input type="hidden" name="id" value={row.id} /> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      {!row ? <label className={label}>ID<input className={field} name="id" required pattern="[a-z0-9-]+" /></label> : <label className={label}>ID<input className={field} value={row.id} disabled readOnly /></label>}
      <label className={label}>Name<input className={field} name="name" defaultValue={row?.name ?? ""} required maxLength={80} /></label>
      <label className={label}>Slug<input className={field} name="slug" defaultValue={row?.slug ?? ""} required maxLength={80} /></label>
      <label className={label}>Display order<input className={field} name="display_order" type="number" min="0" max="10000" defaultValue={row?.display_order ?? 0} required /></label>
    </div>
    <label className={label}>Description<input className={field} name="description" defaultValue={row?.description ?? ""} maxLength={500} /></label>
    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_active" defaultChecked={row?.is_active ?? true} /> Active on storefront</label>
    <Status state={state} /><SaveButton />
  </form>;
}

export function ProductForm({ row, categories }: { row?: {
  id: string; category_id: string; name: string; slug: string; subtitle: string | null;
  description: string | null; product_type: "standard_milk" | "canteen_milk" | "grocery_dairy";
  requires_vendor_selection: boolean; is_active: boolean;
}; categories: Array<{ id: string; name: string }> }) {
  const [state, action] = useActionState(saveProductAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row ? row.name : "Add product"}</h3>
    {row ? <input type="hidden" name="id" value={row.id} /> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      {!row ? <label className={label}>Product ID<input className={field} name="id" required pattern="[a-z0-9-]+" /></label> : <label className={label}>Product ID<input className={field} value={row.id} disabled readOnly /></label>}
      <label className={label}>Name<input className={field} name="name" defaultValue={row?.name ?? ""} required maxLength={120} /></label>
      <label className={label}>Category<select className={field} name="category_id" defaultValue={row?.category_id ?? categories[0]?.id} required>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className={label}>Slug<input className={field} name="slug" defaultValue={row?.slug ?? ""} required maxLength={120} /></label>
      {row ? <input type="hidden" name="product_type" value={row.product_type} /> : null}<label className={label}>Product type<select className={field} name={row ? undefined : "product_type"} defaultValue={row?.product_type ?? "grocery_dairy"} disabled={Boolean(row)}><option value="grocery_dairy">Non-milk dairy</option><option value="standard_milk">Cow / buffalo milk</option><option value="canteen_milk">Canteen milk</option></select></label>
      <label className={label}>Subtitle<input className={field} name="subtitle" defaultValue={row?.subtitle ?? ""} maxLength={160} /></label>
    </div>
    <label className={label}>Description<textarea className={field} name="description" defaultValue={row?.description ?? ""} rows={2} maxLength={2000} /></label>
    <div className="flex flex-wrap gap-5">
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="requires_vendor_selection" defaultChecked={row?.requires_vendor_selection ?? false} /> Requires vendor selection</label>
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_active" defaultChecked={row?.is_active ?? true} /> Active on storefront</label>
    </div>
    <Status state={state} /><SaveButton />
  </form>;
}

export function VariantForm({ row, products }: { row?: {
  id: string; product_id: string; variant_name: string; brand: string | null; pack_size: string;
  pack_unit: string; unit_quantity: number; purchase_price_paise: number | null;
  sheet_delivery_component_paise: number | null; final_price_paise: number | null; is_orderable: boolean;
}; products: Array<{ id: string; name: string }> }) {
  const [state, action] = useActionState(saveVariantAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row ? row.variant_name : "Add SKU / pack size"}</h3>
    {row ? <><input type="hidden" name="id" value={row.id} /><input type="hidden" name="product_id" value={row.product_id} /><input type="hidden" name="pack_size" value={row.pack_size} /><input type="hidden" name="pack_unit" value={row.pack_unit} /><input type="hidden" name="unit_quantity" value={row.unit_quantity} /></> : null}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {!row ? <label className={label}>SKU ID<input className={field} name="id" required pattern="[a-z0-9-]+" /></label> : <label className={label}>SKU ID<input className={field} value={row.id} disabled readOnly /></label>}
      <label className={label}>Product<select className={field} name={row ? undefined : "product_id"} defaultValue={row?.product_id ?? products[0]?.id} required disabled={Boolean(row)}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className={label}>Variant name<input className={field} name="variant_name" defaultValue={row?.variant_name ?? ""} required maxLength={120} /></label>
      <label className={label}>Brand<input className={field} name="brand" defaultValue={row?.brand ?? ""} maxLength={80} /></label>
      <label className={label}>Pack size<input className={field} name={row ? undefined : "pack_size"} defaultValue={row?.pack_size ?? ""} required maxLength={40} placeholder="500 ml" disabled={Boolean(row)} /></label>
      <label className={label}>Pack unit<select className={field} name={row ? undefined : "pack_unit"} defaultValue={row?.pack_unit ?? "ml"} disabled={Boolean(row)}><option>ml</option><option>L</option><option>g</option><option>kg</option><option>piece</option></select></label>
      <label className={label}>Unit quantity<input className={field} name={row ? undefined : "unit_quantity"} type="number" step="0.001" min="0.001" defaultValue={row?.unit_quantity ?? 0.5} required disabled={Boolean(row)} /></label>
      <label className={label}>Purchase price (paise)<input className={field} name="purchase_price_paise" type="number" min="0" defaultValue={row?.purchase_price_paise ?? ""} placeholder="Non-milk only" /></label>
      <label className={label}>Delivery component (paise)<input className={field} name="sheet_delivery_component_paise" type="number" min="0" defaultValue={row?.sheet_delivery_component_paise ?? ""} placeholder="Non-milk only" /></label>
      <label className={label}>Selling price (paise)<input className={field} name="final_price_paise" type="number" min="0" defaultValue={row?.final_price_paise ?? ""} placeholder="Non-milk only" /></label>
    </div>
    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_orderable" defaultChecked={row?.is_orderable ?? true} /> Orderable by customers</label>
    <Status state={state} /><SaveButton />
  </form>;
}

export function ProductImageForm({ products }: { products: Array<{ id: string; name: string }> }) {
  const [state, action] = useActionState(addProductImageAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">Add product image</h3>
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={label}>Product<select className={field} name="product_id" defaultValue={products[0]?.id} required>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className={label}>Local image asset path<input className={field} name="image_url" type="text" placeholder="/images/product-name.webp" pattern="/images/.*" required /></label>
      <label className={label}>Alt text<input className={field} name="alt_text" maxLength={240} /></label>
      <label className={label}>Display order<input className={field} name="display_order" type="number" min="0" max="10000" defaultValue="0" /></label>
    </div>
    <p className="text-xs text-slate-500">Use an existing local asset under /images/. External URLs and file uploads are not supported by this form. Images are added as non-primary records.</p>
    <Status state={state} /><SaveButton />
  </form>;
}


export function SetPrimaryImageForm({ imageId }: { imageId: string }) {
  const [state, action, pending] = useActionState(setPrimaryProductImageAction, initial);
  return (
    <form action={action} className="mt-2 flex flex-wrap items-center gap-2">
      <input type="hidden" name="image_id" value={imageId} />
      <button type="submit" disabled={pending} className="min-h-8 rounded-lg border border-sky-200 bg-white px-3 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-50 disabled:opacity-50">
        {pending ? "Updating…" : "Make primary"}
      </button>
      {state.message ? <span role="status" className="text-xs text-slate-600">{state.message}</span> : null}
    </form>
  );
}
