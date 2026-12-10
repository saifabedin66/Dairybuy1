import type { MetadataRoute } from "next";
import { loadStorefrontCatalogueServer } from "@/lib/services/storefront-server";
import { getPublicSiteUrl } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getPublicSiteUrl();
  const lastModified = new Date();

  const publicRoutes = [
    "",
    "/products",
    "/milk",
    "/about",
    "/contact",
    "/faq",
    "/privacy-policy",
    "/refund-cancellation",
    "/shipping-delivery",
    "/subscription-terms",
    "/terms-and-conditions",
  ];

  const entries: MetadataRoute.Sitemap = publicRoutes.map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified,
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : route === "/products" || route === "/milk" ? 0.9 : 0.5,
  }));

  let productEntries: MetadataRoute.Sitemap = [];
  try {
    const catalogue = await loadStorefrontCatalogueServer();
    productEntries = catalogue.products.map((product) => ({
      url: `${siteUrl}/products/${product.slug}`,
      lastModified,
      changeFrequency: "weekly",
      priority: 0.7,
    }));
  } catch {
    productEntries = [];
  }

  return [...entries, ...productEntries];
}
