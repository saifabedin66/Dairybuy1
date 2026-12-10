import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  updateTag: vi.fn(),
}));

vi.mock("next/cache", () => ({
  updateTag: mocks.updateTag,
}));

import {
  STOREFRONT_CATALOGUE_TAG,
  STOREFRONT_MILK_TAG,
  invalidateStorefrontCaches,
  invalidateStorefrontCatalogueCache,
  invalidateStorefrontMilkCache,
} from "./storefront-cache";

describe("storefront cache invalidation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("invalidates the catalogue cache with the catalogue tag", () => {
    expect(STOREFRONT_CATALOGUE_TAG).toBe("storefront-catalogue");

    invalidateStorefrontCatalogueCache();

    expect(mocks.updateTag).toHaveBeenCalledTimes(1);
    expect(mocks.updateTag).toHaveBeenCalledWith(STOREFRONT_CATALOGUE_TAG);
    expect(mocks.updateTag).toHaveBeenCalledWith("storefront-catalogue");
  });

  it("invalidates the milk cache with the milk tag", () => {
    expect(STOREFRONT_MILK_TAG).toBe("storefront-milk");

    invalidateStorefrontMilkCache();

    expect(mocks.updateTag).toHaveBeenCalledTimes(1);
    expect(mocks.updateTag).toHaveBeenCalledWith(STOREFRONT_MILK_TAG);
    expect(mocks.updateTag).toHaveBeenCalledWith("storefront-milk");
  });

  it("invalidates both caches once per tag", () => {
    invalidateStorefrontCaches();

    expect(mocks.updateTag).toHaveBeenCalledTimes(2);
    expect(mocks.updateTag.mock.calls).toEqual([
      [STOREFRONT_CATALOGUE_TAG],
      [STOREFRONT_MILK_TAG],
    ]);
  });
});
