import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Container } from "@/components/brand/Container";
import { CatalogueBrowser } from "@/components/catalogue/CatalogueBrowser";
import { buttonClasses } from "@/components/ui/button";
import { deliveryFeeLabel } from "@/lib/business";
import type { ProductCategory } from "@/lib/catalogue";
import { loadStorefrontCatalogueServer } from "@/lib/services/storefront-server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Product Catalogue — Dairybuy",
  description:
    "Browse cow and buffalo milk, Ghee, Butter, Cheese, Misti Doi, Tok Doi and Firni in Kolkata.",
  openGraph: {
    title: "Product Catalogue — Dairybuy",
    description:
      "Daily milk, Bengali dairy classics and confirmed essentials delivered in Kolkata.",
    type: "website",
  },
};

const VALID_CATEGORIES = new Set<ProductCategory>([
  "all",
  "milk",
  "canteen-milk",
  "ghee",
  "butter",
  "cheese",
  "doi",
  "sweets",
]);

function normalizeCategory(raw: string | string[] | undefined): ProductCategory {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value || !VALID_CATEGORIES.has(value as ProductCategory)) return "all";
  return value === "sweets" ? "doi" : (value as ProductCategory);
}

type ProductsPageProps = {
  searchParams: Promise<{ category?: string | string[] }>;
};

export default async function ProductsPage({ searchParams }: ProductsPageProps) {
  const resolved = await searchParams;
  const initialCategory = normalizeCategory(resolved.category);
  const catalogue = await loadStorefrontCatalogueServer();

  return (
    <main className="db-page">
      <Container as="section" className="py-(--section-y)">
        <div className="flex flex-col justify-between gap-6 rounded-3xl border border-[#BAE6FD] bg-[#F0F9FF] p-6 sm:p-9 md:flex-row md:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold tracking-wider text-[#9D174D] uppercase">
              Kolkata Daily Storefront · {deliveryFeeLabel()}
            </p>
            <h1 className="mt-2 text-[#141923]">Product Catalogue</h1>
            <p className="mt-3 text-base text-[#4D596B] sm:text-lg">
              Explore dairy products and Bengali sweets from the live Dairybuy catalogue. Looking for daily cow or buffalo milk by vendor and delivery volume?
            </p>
          </div>

          <Link
            href="/milk"
            className={buttonClasses("secondary", "self-start no-underline md:self-auto")}
          >
            <span>Compare Milk Vendors</span>
            <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-8">
          <CatalogueBrowser
            key={initialCategory}
            initialCategory={initialCategory}
            initialCategories={catalogue.categories}
            initialProducts={catalogue.products}
          />
        </div>
      </Container>
    </main>
  );
}
