import { Container } from "@/components/brand/Container";
import { requireAdmin } from "@/lib/services/admin-authorization";
import {
  CategoryForm,
  ProductForm,
  ProductImageForm,
  SetPrimaryImageForm,
  VariantForm,
} from "./CatalogueForms";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminCataloguePage() {
  const { supabase } = await requireAdmin();
  const [categoryResult, productResult, variantResult, imageResult] = await Promise.all([
    supabase.from("categories").select("id,name,slug,description,display_order,is_active").order("display_order"),
    supabase.from("products").select("id,category_id,name,slug,subtitle,description,product_type,requires_vendor_selection,is_active").order("name"),
    supabase.from("product_variants").select("id,product_id,variant_name,brand,pack_size,pack_unit,unit_quantity,purchase_price_paise,sheet_delivery_component_paise,final_price_paise,is_orderable").order("product_id").order("unit_quantity"),
    supabase.from("product_images").select("id,product_id,image_url,alt_text,is_primary,display_order").order("product_id").order("display_order"),
  ]);

  if (categoryResult.error || productResult.error || variantResult.error || imageResult.error) {
    console.error("[admin/catalogue] Read failed", {
      categories: categoryResult.error?.code,
      products: productResult.error?.code,
      variants: variantResult.error?.code,
      images: imageResult.error?.code,
    });
    throw new Error("Unable to load catalogue management data.");
  }

  const categories = categoryResult.data ?? [];
  const products = productResult.data ?? [];
  const variants = variantResult.data ?? [];
  const images = imageResult.data ?? [];
  const productOptions = products.map((item) => ({ id: item.id, name: item.name }));

  return (
    <main className="min-h-[70vh] bg-slate-50 py-8">
      <Container className="max-w-7xl">
        <header className="mb-7">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-sky-700">Dairybuy · Primary Admin</p>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-950">Catalogue management</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            Manage categories, products, pack variants and image references. Deactivate items instead of deleting records used by carts, orders, subscriptions or inventory.
          </p>
        </header>

        <section className="mb-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Categories", categories.length],
            ["Products", products.length],
            ["Variants / SKUs", variants.length],
            ["Image records", images.length],
          ].map(([label, count]) => (
            <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs font-medium text-slate-500">{label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-slate-950">{count}</p>
            </div>
          ))}
        </section>

        <section className="mb-8">
          <div className="mb-3">
            <h2 className="text-xl font-bold text-slate-950">Categories</h2>
            <p className="text-sm text-slate-500">Edit the existing approved category set, visibility and display order. New category IDs require a separate catalogue taxonomy update.</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            {categories.map((row) => <CategoryForm key={row.id} row={row} />)}
          </div>
        </section>

        <section className="mb-8">
          <div className="mb-3">
            <h2 className="text-xl font-bold text-slate-950">Products</h2>
            <p className="text-sm text-slate-500">Active state controls public visibility; milk and canteen products retain their separate vendor rules.</p>
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            <ProductForm categories={categories.map(({ id, name }) => ({ id, name }))} />
            {products.map((row) => <ProductForm key={row.id} row={row} categories={categories.map(({ id, name }) => ({ id, name }))} />)}
          </div>
        </section>

        <section className="mb-8">
          <div className="mb-3">
            <h2 className="text-xl font-bold text-slate-950">Variants and pack sizes</h2>
            <p className="text-sm text-slate-500">Non-milk selling price must equal purchase price plus the sheet delivery component. Milk prices remain in vendor pricing.</p>
          </div>
          <div className="grid gap-3 xl:grid-cols-2">
            <VariantForm products={productOptions} />
            {variants.map((row) => <VariantForm key={row.id} row={row} products={productOptions} />)}
          </div>
        </section>

        <section className="mb-8">
          <div className="mb-3">
            <h2 className="text-xl font-bold text-slate-950">Product images</h2>
            <p className="text-sm text-slate-500">Add existing local /images/ asset references. External URLs and uploads are not supported here.</p>
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <ProductImageForm products={productOptions} />
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <h3 className="font-semibold text-slate-900">Saved image references</h3>
              <ul className="mt-3 divide-y divide-slate-100">
                {images.map((image) => (
                  <li key={image.id} className="py-2 text-sm">
                    <p className="font-medium text-slate-800">{products.find((p) => p.id === image.product_id)?.name ?? image.product_id}</p>
                    <p className="break-all text-xs text-slate-500">{image.image_url}</p>
                    <p className="mt-1 text-xs text-slate-400">{image.is_primary ? "Primary" : "Gallery"} · Order {image.display_order}</p>
                    {!image.is_primary ? <SetPrimaryImageForm imageId={image.id} /> : null}
                  </li>
                ))}
                {!images.length ? <li className="py-3 text-sm text-slate-500">No image records found.</li> : null}
              </ul>
            </div>
          </div>
        </section>
      </Container>
    </main>
  );
}
