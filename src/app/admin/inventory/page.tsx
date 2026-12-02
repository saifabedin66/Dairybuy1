import Link from "next/link";
import { redirect } from "next/navigation";
import { Container } from "@/components/brand/Container";
import { isAdminOrOwner } from "@/lib/services/auth-service";
import { formatInventoryRupees } from "@/lib/services/admin-inventory";
import {
  createSupabaseServerClient,
  isServerSupabaseConfigured,
} from "@/lib/supabase/server";
import { InventoryOperations } from "./InventoryOperations";

export const dynamic = "force-dynamic";
export const revalidate = 0;

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(value));
}

export default async function AdminInventoryPage() {
  if (!isServerSupabaseConfigured()) redirect("/login?next=/admin/inventory");

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) redirect("/login?next=/admin/inventory");

  const { data: roles, error: roleError } = await supabase
    .from("user_roles")
    .select("role")
    .eq("user_id", user.id);

  if (roleError || !(roles ?? []).some((entry) => isAdminOrOwner(entry.role))) {
    redirect("/account");
  }

  const [
    vendorResult,
    areaResult,
    variantResult,
    productResult,
    inventoryResult,
    receiptResult,
    adjustmentResult,
  ] = await Promise.all([
    supabase
      .from("vendors")
      .select("id,name,is_approved")
      .eq("is_approved", true)
      .order("name"),
    supabase
      .from("service_areas")
      .select("id,name,is_active")
      .eq("is_active", true)
      .order("name"),
    supabase
      .from("product_variants")
      .select("id,product_id,variant_name,brand,pack_size,is_orderable")
      .order("product_id")
      .order("unit_quantity"),
    supabase
      .from("products")
      .select("id,name,product_type,is_active"),
    supabase
      .from("inventory")
      .select("id,product_variant_id,service_area_id,available_stock,reserved_stock,safety_stock,updated_at")
      .order("updated_at", { ascending: false }),
    supabase
      .from("inventory_receipts")
      .select("id,receipt_number,vendor_id,service_area_id,received_at,total_units,total_cost_paise,vendor_reference")
      .order("received_at", { ascending: false })
      .limit(10),
    supabase
      .from("inventory_stock_adjustments")
      .select("id,adjustment_number,inventory_id,adjustment_type,quantity_delta,reason,created_at")
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  if (
    vendorResult.error ||
    areaResult.error ||
    variantResult.error ||
    productResult.error ||
    inventoryResult.error ||
    receiptResult.error ||
    adjustmentResult.error
  ) {
    console.error("[admin/inventory] Query failed:", {
      vendors: vendorResult.error?.message,
      areas: areaResult.error?.message,
      variants: variantResult.error?.message,
      products: productResult.error?.message,
      inventory: inventoryResult.error?.message,
      receipts: receiptResult.error?.message,
      adjustments: adjustmentResult.error?.message,
    });
    throw new Error("Unable to load physical inventory operations.");
  }

  const products = productResult.data ?? [];
  const productById = new Map(products.map((product) => [product.id, product]));
  const allVariants = variantResult.data ?? [];
  const variants = allVariants.filter((variant) => {
    const product = productById.get(variant.product_id);
    return variant.is_orderable && product?.is_active && product.product_type === "grocery_dairy";
  });
  const variantById = new Map(allVariants.map((variant) => [variant.id, variant]));
  const areaById = new Map((areaResult.data ?? []).map((area) => [area.id, area]));
  const vendorById = new Map((vendorResult.data ?? []).map((vendor) => [vendor.id, vendor]));
  const inventoryById = new Map((inventoryResult.data ?? []).map((row) => [row.id, row]));

  function variantLabel(variantId: string) {
    const variant = variantById.get(variantId);
    const product = variant ? productById.get(variant.product_id) : undefined;
    return [
      variant?.brand,
      product?.name,
      variant?.variant_name,
      variant?.pack_size,
    ].filter(Boolean).join(" ") || "Unknown product";
  }

  const physicalInventory = (inventoryResult.data ?? []).filter((row) => {
    const variant = variantById.get(row.product_variant_id);
    const product = variant ? productById.get(variant.product_id) : undefined;
    return product?.product_type === "grocery_dairy";
  });

  const vendorOptions = (vendorResult.data ?? []).map((vendor) => ({
    id: vendor.id,
    label: vendor.name,
  }));
  const areaOptions = (areaResult.data ?? []).map((area) => ({
    id: area.id,
    label: area.name,
  }));
  const variantOptions = variants.map((variant) => ({
    id: variant.id,
    label: variantLabel(variant.id),
  }));
  const inventoryOptions = physicalInventory.map((row) => ({
    id: row.id,
    label:
      variantLabel(row.product_variant_id) +
      " · " +
      (row.service_area_id ? areaById.get(row.service_area_id)?.name ?? "Unknown area" : "No service area") +
      " · Available " +
      row.available_stock,
  }));

  const totalAvailable = physicalInventory.reduce((sum, row) => sum + row.available_stock, 0);
  const totalReserved = physicalInventory.reduce((sum, row) => sum + row.reserved_stock, 0);
  const outOfStockCount = physicalInventory.filter((row) => row.available_stock <= 0).length;

  return (
    <main className="db-page min-h-[70vh] py-(--section-y)">
      <Container className="max-w-6xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.16em] text-[#0284C7] uppercase">
              Dairybuy · Operations
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-[#141923] sm:text-4xl">
              Physical inventory
            </h1>
            <p className="mt-2 text-sm text-[#64748B]">
              Primary Admin only · Vendor receiving, audited adjustments and stock ledger
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/admin" className="text-sm font-semibold text-[#0284C7] underline">
              Admin dashboard
            </Link>
            <Link href="/account" className="text-sm font-semibold text-[#0284C7] underline">
              Back to account
            </Link>
          </div>
        </header>

        <section aria-label="Inventory summary" className="grid gap-3 sm:grid-cols-3">
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm font-medium text-[#64748B]">Available units</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{totalAvailable}</p>
            <p className="mt-1 text-xs text-[#64748B]">Physical stock on hand, before reservations</p>
          </article>
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm font-medium text-[#64748B]">Reserved units</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{totalReserved}</p>
            <p className="mt-1 text-xs text-[#64748B]">Allocated to active order reservations</p>
          </article>
          <article className="rounded-2xl border border-[#E2E8F0] bg-white p-5">
            <p className="text-sm font-medium text-[#64748B]">Out-of-stock SKUs</p>
            <p className="mt-2 text-3xl font-bold tabular-nums text-[#141923]">{outOfStockCount}</p>
            <p className="mt-1 text-xs text-[#64748B]">Non-milk inventory rows with no units on hand</p>
          </article>
        </section>

        <div className="mt-6 rounded-2xl border border-[#BAE6FD] bg-[#F0F9FF] p-4 text-sm leading-6 text-[#0C4A6E]">
          Milk is centrally supplied by Dairybuy and does not reserve physical inventory. This screen accepts only active, orderable non-milk dairy SKUs. All stock changes go through audited database RPCs; direct inventory table writes are not used.
        </div>

        <section className="mt-6">
          <InventoryOperations
            vendors={vendorOptions}
            areas={areaOptions}
            variants={variantOptions}
            inventoryRows={inventoryOptions}
          />
          {vendorsEmpty(vendorOptions.length, areaOptions.length, variantOptions.length)}
        </section>

        <section className="mt-8">
          <div className="mb-3">
            <h2 className="text-xl font-bold text-[#141923]">Current stock by service area</h2>
            <p className="mt-1 text-sm text-[#64748B]">Available stock is physical on-hand; reserved stock is allocated within that quantity.</p>
          </div>
          {physicalInventory.length ? (
            <div className="overflow-x-auto rounded-2xl border border-[#E2E8F0] bg-white">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-[#F8FAFC] text-xs text-[#64748B]">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Product / SKU</th>
                    <th className="px-4 py-3 font-semibold">Service area</th>
                    <th className="px-4 py-3 text-right font-semibold">Available</th>
                    <th className="px-4 py-3 text-right font-semibold">Reserved</th>
                    <th className="px-4 py-3 text-right font-semibold">Free to allocate</th>
                    <th className="px-4 py-3 text-right font-semibold">Safety stock</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {physicalInventory.map((row) => {
                    const free = row.available_stock - row.reserved_stock;
                    return (
                      <tr key={row.id}>
                        <td className="px-4 py-3 font-semibold text-[#141923]">{variantLabel(row.product_variant_id)}</td>
                        <td className="px-4 py-3 text-[#475569]">{row.service_area_id ? areaById.get(row.service_area_id)?.name ?? "Unknown" : "Not assigned"}</td>
                        <td className="px-4 py-3 text-right font-semibold tabular-nums text-[#141923]">{row.available_stock}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475569]">{row.reserved_stock}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475569]">{free}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475569]">{row.safety_stock}</td>
                        <td className="px-4 py-3">
                          <span className={"inline-flex rounded-full px-2.5 py-1 text-xs font-semibold " + (row.available_stock <= 0 ? "bg-rose-50 text-rose-700" : free <= row.safety_stock ? "bg-amber-50 text-amber-800" : "bg-emerald-50 text-emerald-800")}>
                            {row.available_stock <= 0 ? "Out of stock" : free <= row.safety_stock ? "Low stock" : "In stock"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#CBD5E1] bg-white p-7 text-center text-sm text-[#64748B]">
              No physical inventory rows exist for non-milk products yet. Record a vendor receipt to create stock rows.
            </div>
          )}
        </section>

        <section className="mt-8 grid gap-5 lg:grid-cols-2">
          <div>
            <h2 className="mb-3 text-lg font-bold text-[#141923]">Recent vendor receipts</h2>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white">
              {(receiptResult.data ?? []).length ? (
                <ul className="divide-y divide-[#E2E8F0]">
                  {(receiptResult.data ?? []).map((receipt) => (
                    <li key={receipt.id} className="p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#141923]">{receipt.receipt_number}</p>
                          <p className="mt-1 text-xs text-[#64748B]">
                            {vendorById.get(receipt.vendor_id)?.name ?? "Vendor"} · {areaById.get(receipt.service_area_id)?.name ?? "Service area"}
                          </p>
                        </div>
                        <p className="text-sm font-semibold tabular-nums text-[#141923]">{formatInventoryRupees(receipt.total_cost_paise)}</p>
                      </div>
                      <p className="mt-2 text-xs text-[#64748B]">
                        {receipt.total_units} units · {formatDate(receipt.received_at)}
                        {receipt.vendor_reference ? " · Ref " + receipt.vendor_reference : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="p-5 text-sm text-[#64748B]">No vendor receipts recorded yet.</p>
              )}
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-lg font-bold text-[#141923]">Recent stock adjustments</h2>
            <div className="rounded-2xl border border-[#E2E8F0] bg-white">
              {(adjustmentResult.data ?? []).length ? (
                <ul className="divide-y divide-[#E2E8F0]">
                  {(adjustmentResult.data ?? []).map((adjustment) => {
                    const inventory = inventoryById.get(adjustment.inventory_id);
                    const area = inventory?.service_area_id ? areaById.get(inventory.service_area_id)?.name : null;
                    return (
                      <li key={adjustment.id} className="p-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#141923]">{adjustment.adjustment_number}</p>
                            <p className="mt-1 text-xs text-[#64748B]">
                              {inventory ? variantLabel(inventory.product_variant_id) : "Inventory item"}{area ? " · " + area : ""}
                            </p>
                          </div>
                          <p className={"text-sm font-bold tabular-nums " + (adjustment.quantity_delta < 0 ? "text-[#9D174D]" : "text-[#166534]")}>
                            {adjustment.quantity_delta > 0 ? "+" : ""}{adjustment.quantity_delta} units
                          </p>
                        </div>
                        <p className="mt-2 text-xs text-[#475569]">{adjustment.adjustment_type.replaceAll("_", " ")} · {adjustment.reason}</p>
                        <p className="mt-1 text-xs text-[#64748B]">{formatDate(adjustment.created_at)}</p>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="p-5 text-sm text-[#64748B]">No stock adjustments recorded yet.</p>
              )}
            </div>
          </div>
        </section>
      </Container>
    </main>
  );
}

function vendorsEmpty(vendorCount: number, areaCount: number, variantCount: number) {
  if (vendorCount > 0 && areaCount > 0 && variantCount > 0) return null;
  const missing = [
    vendorCount === 0 ? "an approved vendor" : "",
    areaCount === 0 ? "an active service area" : "",
    variantCount === 0 ? "an active non-milk product SKU" : "",
  ].filter(Boolean).join(", ");
  return (
    <p role="status" className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
      Stock receiving is unavailable until the catalogue has {missing}.
    </p>
  );
}
