import { updateTag } from "next/cache";

export const STOREFRONT_CATALOGUE_TAG = "storefront-catalogue";
export const STOREFRONT_MILK_TAG = "storefront-milk";

export function invalidateStorefrontCatalogueCache(): void {
  updateTag(STOREFRONT_CATALOGUE_TAG);
}

export function invalidateStorefrontMilkCache(): void {
  updateTag(STOREFRONT_MILK_TAG);
}

export function invalidateStorefrontCaches(): void {
  invalidateStorefrontCatalogueCache();
  invalidateStorefrontMilkCache();
}
