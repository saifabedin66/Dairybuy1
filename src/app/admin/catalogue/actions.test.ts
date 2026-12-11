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

import { setPrimaryProductImageAction } from "./actions";

const imageId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

function form(id = imageId) {
  const formData = new FormData();
  formData.set("image_id", id);
  return formData;
}

describe("setPrimaryProductImageAction", () => {
  let rpcSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    rpcSpy = vi.fn().mockResolvedValue({ data: { product_id: "product-1" }, error: null });
    mocks.getAdminContext.mockResolvedValue({
      ok: true,
      supabase: { rpc: rpcSpy },
      user: { id: "primary-admin" },
    });
  });

  it("invalidates every storefront surface that renders product images", async () => {
    const result = await setPrimaryProductImageAction(
      { success: false, message: "" },
      form(),
    );

    expect(result.success).toBe(true);
    expect(rpcSpy).toHaveBeenCalledWith("set_primary_product_image", {
      p_image_id: imageId,
    });
    expect(mocks.revalidatePath.mock.calls.map(([path]) => path)).toEqual([
      "/admin/catalogue",
      "/admin/vendors",
      "/admin/pricing",
      "/products",
      "/milk",
    ]);
    expect(mocks.invalidateStorefrontCaches).toHaveBeenCalledTimes(1);
  });

  it("does not invalidate caches for an invalid image id", async () => {
    const result = await setPrimaryProductImageAction(
      { success: false, message: "" },
      form("not-a-uuid"),
    );

    expect(result.success).toBe(false);
    expect(rpcSpy).not.toHaveBeenCalled();
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
    expect(mocks.invalidateStorefrontCaches).not.toHaveBeenCalled();
  });
});
