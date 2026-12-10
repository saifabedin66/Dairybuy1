import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductDetail } from "@/components/catalogue/ProductDetail";
import type { CatalogueProduct } from "@/lib/catalogue";
import { loadStorefrontCatalogueServer } from "@/lib/services/storefront-server";

type ProductDetailPageProps = {
  params: Promise<{ slug: string }>;
};

const DESCRIPTION_LIMIT = 160;

function buildProductDescription(product: CatalogueProduct): string {
  const text =
    product.description.trim() ||
    product.subtitle.trim() ||
    `Buy ${product.name} online from Dairybuy with confirmed pack sizes and daily Kolkata delivery.`;
  if (text.length <= DESCRIPTION_LIMIT) return text;
  return `${text.slice(0, DESCRIPTION_LIMIT - 3).trimEnd()}...`;
}

async function findProduct(
  slug: string,
): Promise<CatalogueProduct | undefined> {
  const catalogue = await loadStorefrontCatalogueServer();
  return catalogue.products.find((product) => product.slug === slug);
}

export async function generateMetadata({
  params,
}: ProductDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const product = await findProduct(slug);
  if (!product) notFound();
  return {
    title: `${product.name} — Dairybuy`,
    description: buildProductDescription(product),
    alternates: { canonical: `/products/${product.slug}` },
  };
}

export default async function ProductDetailPage({
  params,
}: ProductDetailPageProps) {
  const { slug } = await params;
  const product = await findProduct(slug);
  if (!product) notFound();
  return <ProductDetail slug={slug} initialProducts={[product]} key={slug} />;
}
