import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  isServerSupabaseConfigured: vi.fn(),
  loadStorefrontMilkCatalogue: vi.fn(),
  getLocalMilkCatalogue: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  isServerSupabaseConfigured: mocks.isServerSupabaseConfigured,
}));

vi.mock("@/lib/services/storefront-server", () => ({
  loadStorefrontMilkCatalogue: mocks.loadStorefrontMilkCatalogue,
}));

vi.mock("@/lib/services/vendor-db-service", () => ({
  getLocalMilkCatalogue: mocks.getLocalMilkCatalogue,
}));

import { GET } from "./route";

const canteen = {
  id: "canteen",
  name: "Dairybuy Canteen Milk",
  pricing: { perDeliveryPaise: 3500 },
};

describe("GET /api/canteen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isServerSupabaseConfigured.mockReturnValue(true);
  });

  it("serves the tagged milk catalogue with the public 15s cache header", async () => {
    mocks.loadStorefrontMilkCatalogue.mockResolvedValue({
      vendors: [],
      canteen,
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe(
      "public, s-maxage=15, must-revalidate",
    );
    expect(mocks.loadStorefrontMilkCatalogue).toHaveBeenCalledTimes(1);
    const body = await response.json();
    expect(body.data.vendor).toEqual(canteen);
  });

  it("returns 503 without caching when canteen milk is absent", async () => {
    mocks.loadStorefrontMilkCatalogue.mockResolvedValue({
      vendors: [],
      canteen: null,
    });

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("keeps the static catalogue fallback when Supabase is not configured", async () => {
    mocks.isServerSupabaseConfigured.mockReturnValue(false);
    mocks.getLocalMilkCatalogue.mockReturnValue({ canteen });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(mocks.getLocalMilkCatalogue).toHaveBeenCalledTimes(1);
    expect(mocks.loadStorefrontMilkCatalogue).not.toHaveBeenCalled();
  });
});
