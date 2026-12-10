import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ loadPublicCatalogueByCategory: vi.fn() }));
vi.mock("@/lib/services/storefront-server", () => ({
  loadPublicCatalogueByCategory: mocks.loadPublicCatalogueByCategory,
}));
import { GET } from "./route";

describe("GET /api/catalogue cache contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadPublicCatalogueByCategory.mockResolvedValue({ categories: [], products: [], totalCount: 0 });
  });

  it("requires revalidation after the 15-second shared-cache freshness window", async () => {
    const response = await GET(new Request("https://dairybuy.com/api/catalogue"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=15, must-revalidate");
  });

  it("normalizes unknown categories to all", async () => {
    await GET(new Request("https://dairybuy.com/api/catalogue?category=unknown"));
    expect(mocks.loadPublicCatalogueByCategory).toHaveBeenCalledWith("all");
  });

  it("does not cache database failures", async () => {
    mocks.loadPublicCatalogueByCategory.mockRejectedValueOnce(new Error("database unavailable"));
    const response = await GET(new Request("https://dairybuy.com/api/catalogue"));
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
