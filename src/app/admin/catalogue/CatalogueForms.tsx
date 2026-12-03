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
  return state.message ? <p role="status" className={state.success ? "text-xs text-emerald-700" : "text-xs text-rose-700"}>{state.message}</p> : null;
}
function SaveButton() {
  return <button type="submit" className="min-h-10 rounded-lg bg-sky-700 px-4 py-2 text-sm font-semibold text-white hover:bg-sky-800">Save changes</button>;
}

export function CategoryForm({ row }: { row: { id: string; name: string; slug: string; description: string | null; display_order: number; is_active: boolean } }) {
  const [state, action] = useActionState(saveCategoryAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row.name}</h3>
    <input type="hidden" name="id" value={row.id} />
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={label}>Name<input className={field} name="name" defaultValue={row.name} required maxLength={80} /></label>
      <label className={label}>Slug<input className={field} name="slug" defaultValue={row.slug} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={80} /></label>
      <label className={label}>Display order<input className={field} name="display_order" type="number" min="0" max="10000" defaultValue={row.display_order} required /></label>
    </div>
    <label className={label}>Description<textarea className={field} name="description" defaultValue={row.description ?? ""} rows={2} maxLength={500} /></label>
    <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_active" defaultChecked={row.is_active} /> Active on storefront</label>
    <Status state={state} /><SaveButton />
  </form>;
}

export function ProductForm({ row, categories }: { row?: { id: string; category_id: string; name: string; slug: string; subtitle: string | null; description: string | null; product_type: string; requires_vendor_selection: boolean; is_active: boolean }; categories: Array<{ id: string; name: string }> }) {
  const [state, action] = useActionState(saveProductAction, initial);
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row ? row.name : "Add product"}</h3>
    {row ? <input type="hidden" name="id" value={row.id} /> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      {!row ? <label className={label}>Product ID<input className={field} name="id" required pattern="[a-z0-9-]+" /></label> : null}
      <label className={label}>Category<select className={field} name="category_id" defaultValue={row?.category_id ?? categories[0]?.id} required>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label className={label}>Name<input className={field} name="name" defaultValue={row?.name ?? ""} required maxLength={120} /></label>
      <label className={label}>Slug<input className={field} name="slug" defaultValue={row?.slug ?? ""} required pattern="[a-z0-9]+(?:-[a-z0-9]+)*" maxLength={120} /></label>
      <label className={label}>Product type<select className={field} name="product_type" defaultValue={row?.product_type ?? "standard_milk"} disabled={Boolean(row)}><option value="standard_milk">Standard milk</option><option value="canteen_milk">Canteen milk</option><option value="grocery_dairy">Grocery / dairy</option></select></label>
      <label className={label}>Subtitle<input className={field} name="subtitle" defaultValue={row?.subtitle ?? ""} maxLength={160} /></label>
    </div>
    <label className={label}>Description<textarea className={field} name="description" defaultValue={row?.description ?? ""} rows={3} maxLength={2000} /></label>
    <div className="flex flex-wrap gap-5">
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="requires_vendor_selection" defaultChecked={row?.requires_vendor_selection ?? false} /> Requires vendor selection</label>
      <label className="flex items-center gap-2 text-sm text-slate-700"><input type="checkbox" name="is_active" defaultChecked={row?.is_active ?? true} /> Active on storefront</label>
    </div>
    <Status state={state} /><SaveButton />
  </form>;
}

export function VariantForm({ row, products }: { row?: { id: string; product_id: string; variant_name: string; brand: string | null; pack_size: string; pack_unit: string; unit_quantity: number; purchase_price_paise: number | null; sheet_delivery_component_paise: number | null; final_price_paise: number | null; is_orderable: boolean }; products: Array<{ id: string; name: string; product_type: string }> }) {
  const [state, action] = useActionState(saveVariantAction, initial);
  const grocery = products.find((p) => p.id === row?.product_id)?.product_type === "grocery_dairy";
  return <form action={action} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4">
    <h3 className="font-semibold text-slate-900">{row ? row.variant_name : "Add SKU / pack variant"}</h3>
    {row ? <input type="hidden" name="id" value={row.id} /> : null}
    <div className="grid gap-3 sm:grid-cols-2">
      {!row ? <label className={label}>SKU ID<input className={field} name="id" required pattern="[a-z0-9-]+" /></label> : null}
      <label className={label}>Product<select className={field} name="product_id" defaultValue={row?.product_id ?? products[0]?.id} required disabled={Boolean(row)}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
      <label className={label}>Variant name<input className={field} name="variant_name" defaultValue={row?.variant_name ?? ""} required maxLength={120} /></label>
      <label className={label}>Brand<input className={field} name="brand" defaultValue={row?.brand ?? ""} maxLength={80} /></label>
      <label className={label}>Pack size<input className={field} name="pack_size" defaultValue={row?.pack_size ?? ""} required maxLength={40} readOnly={Boolean(row)} /></label>
      <label className={label}>Pack unit<select className={field} name="pack_unit" defaultValue={row?.pack_unit ?? "ml"} disabled={Boolean(row)}><option value="ml">ml</option><option value="L">L</option><option value="g">g</option><option value="kg">kg</option><option value="piece">piece</option></select></label>
      <label className={label}>Unit quantity<input className={field} name="unit_quantity" type="number" min="0.001" step="0.001" defaultValue={row?.unit_quantity ?? ""} required readOnly={Boolean(row)} /></label>
    </div>
    {grocery || (!row && products[0]?.product_type === "grocery_dairy") ? <div className="grid gap-3 sm:grid-cols-3">
      <label className={label}>Purchase price (paise)<input className={field} name="purchase_price_paise" type="number" min="1" step="1" defaultValue={row?.purchase_price_paise ?? ""} /></label>
      <label className={label}>Sheet component (paise)<input className={field} name="sheet_delivery_component_paise" type="number" min="0" step="1" defaultValue={row?.sheet_delivery_component_paise ?? ""} /></label>
      <label className={label}>Final price (paise)<input className={field} name="final_price_paise" type="number" min="1" step="1" defaultValue={row?.final_price_paise ?? ""} /></label>
    </div> : <p className="text-xs text-slate-500">Milk SKUs are priced by vendor under Pricing. No catalogue price is stored here.</p>}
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
