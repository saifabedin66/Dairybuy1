import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ loadStorefrontMilkCatalogue: vi.fn() }));
vi.mock("@/lib/services/storefront-server", () => ({
  loadStorefrontMilkCatalogue: mocks.loadStorefrontMilkCatalogue,
}));
import { GET } from "./route";

describe("GET /api/vendors/milk cache contract", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.loadStorefrontMilkCatalogue.mockResolvedValue({ vendors: [], canteen: null });
  });

  it("requires revalidation after the 15-second shared-cache freshness window", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=15, must-revalidate");
  });

  it("does not cache database failures", async () => {
    mocks.loadStorefrontMilkCatalogue.mockRejectedValueOnce(new Error("database unavailable"));
    const response = await GET();
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
});
