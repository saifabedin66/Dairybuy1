import type { MetadataRoute } from "next";

const siteUrl = "https://dairybuy.com";

export default function sitemap(): MetadataRoute.Sitemap {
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

  return publicRoutes.map((route) => ({
    url: `${siteUrl}${route}`,
    lastModified,
    changeFrequency: route === "" ? "daily" : "weekly",
    priority: route === "" ? 1 : route === "/products" || route === "/milk" ? 0.9 : 0.5,
  }));
}
