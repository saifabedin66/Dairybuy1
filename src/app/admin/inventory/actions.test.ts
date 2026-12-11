import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAdminContext: vi.fn(),
  revalidatePath: vi.fn(),
  invalidateStorefrontCaches: vi.fn(),
}));

vi.mock("@/lib/services/admin-authorization", () => ({
  getAdminContext: mocks.getAdminContext,
}));

vi.mock("next/cache", () => ({
  revalidatePath: mocks.revalidatePath,
}));

vi.mock("@/lib/services/storefront-cache", () => ({
  invalidateStorefrontCaches: mocks.invalidateStorefrontCaches,
  invalidateStorefrontCatalogueCache: mocks.invalidateStorefrontCaches,
}));

import {
  adjustInventoryStockAction,
  receiveInventoryStockAction,
} from "./actions";

const ids = {
  vendor: "11111111-1111-4111-8111-111111111111",
  serviceArea: "00000000-0000-0000-0000-000000000000",
  product: "22222222-2222-4222-8222-222222222222",
  variant: "33333333-3333-4333-8333-333333333333",
  inventory: "44444444-4444-4444-8444-444444444444",
};

type TableRows = Record<string, unknown[]>;

let tables: TableRows = {};
let rpcSpy: ReturnType<typeof vi.fn>;

function builderFor(table: string) {
  const rows = tables[table] ?? [];
  const builder = {
    select: () => builder,
    eq: () => builder,
    in: () => Promise.resolve({ data: rows, error: null }),
    maybeSingle: () => Promise.resolve({ data: rows[0] ?? null, error: null }),
  };
  return builder;
}

function useClient(data: unknown) {
  rpcSpy = vi.fn().mockResolvedValue({ data, error: null });
  const supabase = {
    from: (table: string) => builderFor(table),
    rpc: rpcSpy,
  };
  mocks.getAdminContext.mockResolvedValue({
    ok: true,
    supabase,
    user: { id: "primary-admin" },
  });
}

function receiptForm() {
  const form = new FormData();
  form.set("vendorId", ids.vendor);
  form.set("serviceAreaId", ids.serviceArea);
  form.set("vendorReference", "PO-1");
  form.set("notes", "");
  form.set("idempotencyKey", ids.inventory);
  form.set("variantId", ids.variant);
  form.set("quantity", "5");
  form.set("unitCostRupees", "10.50");
  return form;
}

function adjustmentForm() {
  const form = new FormData();
  form.set("inventoryId", ids.inventory);
  form.set("adjustmentType", "damage");
  form.set("quantity", "2");
  form.set("reason", "Broken carton on arrival");
  form.set("evidenceReference", "photo-1");
  form.set("idempotencyKey", ids.variant);
  return form;
}

function expectStorefrontInvalidation() {
  expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
    "/admin/inventory",
    "/admin",
    "/products",
    "/milk",
  ]);
  expect(mocks.invalidateStorefrontCaches).toHaveBeenCalledTimes(1);
}

describe("inventory storefront invalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tables = {};
  });

  it("revalidates storefront pages after a stock receipt", async () => {
    tables = {
      product_variants: [
        { id: ids.variant, product_id: ids.product, is_orderable: true },
      ],
      products: [
        { id: ids.product, product_type: "grocery_dairy", is_active: true },
      ],
    };
    useClient([
      {
        receipt_id: "receipt-1",
        receipt_number: "RC-1",
        total_units: 5,
        total_cost_paise: 5250,
        was_replayed: false,
      },
    ]);

    const result = await receiveInventoryStockAction(
      { success: false, message: "" },
      receiptForm(),
    );

    expect(result.success).toBe(true);
    expectStorefrontInvalidation();
  });

  it("revalidates storefront pages after a stock adjustment", async () => {
    tables = {
      inventory: [{ product_variant_id: ids.variant }],
      product_variants: [{ product_id: ids.product }],
      products: [{ product_type: "grocery_dairy" }],
    };
    useClient([
      {
        adjustment_id: "adjustment-1",
        adjustment_number: "AD-1",
        available_stock: 12,
        was_replayed: false,
      },
    ]);

    const result = await adjustInventoryStockAction(
      { success: false, message: "" },
      adjustmentForm(),
    );

    expect(result.success).toBe(true);
    expectStorefrontInvalidation();
  });

  it("does not touch caches when the receipt is rejected", async () => {
    tables = {
      product_variants: [
        { id: ids.variant, product_id: ids.product, is_orderable: false },
      ],
      products: [
        { id: ids.product, product_type: "grocery_dairy", is_active: true },
      ],
    };
    useClient([]);

    const result = await receiveInventoryStockAction(
      { success: false, message: "" },
      receiptForm(),
    );

    expect(result.success).toBe(false);
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.invalidateStorefrontCaches).not.toHaveBeenCalled();
  });
});
