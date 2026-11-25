export type ResolvedProductImage = string;

/** Canonical customer-facing imagery. Variant files override category/product masters. */
const VARIANT_IMAGES: Readonly<Record<string, string>> = {
  "ghee-red-cow-200ml": "/images/products/red-cow-ghee-200ml.webp",
  "ghee-red-cow-500ml": "/images/products/red-cow-ghee-500ml.webp",
  "ghee-ashirvaad-200ml": "/images/products/aashirvaad-ghee-200ml.webp",
  "ghee-ashirvaad-500ml": "/images/products/aashirvaad-ghee-500ml.webp",
  "butter-amul-100g": "/images/products/amul-butter-100g.webp",
  "butter-amul-200g": "/images/products/amul-butter-200g.webp",
  "butter-amul-500g": "/images/products/amul-butter-500g.webp",
  "butter-delicious-100g": "/images/products/delicious-butter-100g.webp",
  "butter-delicious-500g": "/images/products/delicious-butter-500g.webp",
  "cheese-amul-slices-100g": "/images/products/Amul-cheese-slices-100gm.webp",
  "cheese-amul-slices-200g": "/images/products/Amul-cheese-slices-200gm.webp",
  "cheese-amul-blocs-200g": "/images/products/Amul-cheese-blocks-200gm.webp",
  "cheese-amul-blocs-500g": "/images/products/Amul-cheese-blocks-500gm.webp",
};

const MASTER_IMAGES: Readonly<Record<string, string>> = {
  "milk-cow": "/images/Cow_milk.webp",
  "milk-buffalo": "/images/Buffalo_milk.webp",
  "milk-canteen": "/images/Canteen_milk.webp",
  "ghee-red-cow": "/images/Ghee.webp",
  "ghee-ashirvaad": "/images/Ghee.webp",
  "butter-amul": "/images/Butter.webp",
  "butter-delicious": "/images/Butter.webp",
  "cheese-amul-slices": "/images/Cheese.webp",
  "cheese-amul-blocs": "/images/Cheese.webp",
  "doi-misti": "/images/Misti_doi.webp",
  "doi-tok": "/images/Tok_doi.webp",
  "sweet-firni": "/images/Firni_sweets.webp",
};

export function resolveProductImage(
  productId: string,
  fallbackSrc: string,
  variantId?: string,
): ResolvedProductImage {
  if (variantId && VARIANT_IMAGES[variantId]) return VARIANT_IMAGES[variantId]!;
  return MASTER_IMAGES[productId] ?? fallbackSrc;
}

export function resolveMilkImage(type: "cow" | "buffalo" | "canteen"): string {
  if (type === "cow") return MASTER_IMAGES["milk-cow"]!;
  if (type === "buffalo") return MASTER_IMAGES["milk-buffalo"]!;
  return MASTER_IMAGES["milk-canteen"]!;
}

export const PRODUCT_VARIANT_IMAGES = VARIANT_IMAGES;
