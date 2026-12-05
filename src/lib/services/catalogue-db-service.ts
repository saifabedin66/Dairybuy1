import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Tables } from '@/lib/supabase/types';
import type {
  CategoryMeta,
  ProductCategory,
  ProductItem,
  ProductVariantItem,
} from '@/lib/services/catalogue-service';

type PublicCatalogueRow = Database['public']['Views']['public_catalogue']['Row'];
type ProductImageRow = Pick<Tables<'product_images'>, 'product_id' | 'image_url' | 'alt_text' | 'is_primary' | 'display_order'>;
export type CatalogueQueryClient = SupabaseClient<Database>;

const CATEGORY_IDS = new Set<ProductCategory>([
  'milk', 'canteen-milk', 'ghee', 'butter', 'cheese', 'doi', 'firni',
]);

/** Images and merchandising flags are presentation metadata, not price/catalogue facts. */
const PRESENTATION: Record<string, { image: string; imageAlt: string; featured?: boolean; breakfastBoxIncluded?: boolean }> = {
  'milk-cow': { image: '/images/Cow_milk.webp', imageAlt: 'Fresh cow milk', featured: true, breakfastBoxIncluded: true },
  'milk-buffalo': { image: '/images/Buffalo_milk.webp', imageAlt: 'Fresh buffalo milk', featured: true },
  'milk-canteen': { image: '/images/Canteen_milk.webp', imageAlt: 'Canteen milk' },
  'ghee-red-cow': { image: '/images/Ghee.webp', imageAlt: 'Red Cow pure ghee', featured: true },
  'ghee-ashirvaad': { image: '/images/Ghee.webp', imageAlt: 'Ashirvaad ghee' },
  'butter-amul': { image: '/images/Butter.webp', imageAlt: 'Amul butter', featured: true, breakfastBoxIncluded: true },
  'butter-delicious': { image: '/images/Butter.webp', imageAlt: 'Delicious table butter' },
  'cheese-amul-slices': { image: '/images/Cheese.webp', imageAlt: 'Amul cheese slices', featured: true },
  'cheese-amul-blocs': { image: '/images/Cheese.webp', imageAlt: 'Amul cheese block' },
  'doi-misti': { image: '/images/Misti_doi.webp', imageAlt: 'Misti Doi', featured: true },
  'doi-tok': { image: '/images/Tok_doi.webp', imageAlt: 'Tok Doi', featured: true },
  'sweet-firni': { image: '/images/Firni_sweets.webp', imageAlt: 'Firni', featured: true },
};

const FALLBACK_PRESENTATION: { image: string; imageAlt: string; featured?: boolean; breakfastBoxIncluded?: boolean } = {
  image: '/images/products/milk.jpg',
  imageAlt: 'Dairybuy dairy product',
};

function required<T>(value: T | null, field: string): T {
  if (value === null) throw new Error(`Public catalogue view returned null for required field: ${field}`);
  return value;
}

export function mapPublicCatalogueRows(
  rows: readonly PublicCatalogueRow[],
  images: readonly ProductImageRow[] = [],
): { categories: CategoryMeta[]; products: ProductItem[] } {
  const imageByProduct = new Map<string, ProductImageRow>();
  for (const image of [...images].sort((a, b) => Number(b.is_primary) - Number(a.is_primary) || a.display_order - b.display_order)) {
    if (!imageByProduct.has(image.product_id)) imageByProduct.set(image.product_id, image);
  }
  const categoryMap = new Map<string, CategoryMeta>();
  const productMap = new Map<string, ProductItem>();

  for (const row of rows) {
    const categoryId = required(row.category_id, 'category_id');
    const categoryName = required(row.category_name, 'category_name');
    if (!CATEGORY_IDS.has(categoryId as ProductCategory)) continue;

    if (!categoryMap.has(categoryId)) {
      categoryMap.set(categoryId, {
        id: categoryId as ProductCategory,
        label: categoryName,
        description: row.category_description ?? '',
      });
    }

    const productId = required(row.product_id, 'product_id');
    let product = productMap.get(productId);
    if (!product) {
      const presentation = PRESENTATION[productId] ?? FALLBACK_PRESENTATION;
      const image = imageByProduct.get(productId);
      product = {
        id: productId,
        categoryId: categoryId as ProductCategory,
        name: required(row.product_name, 'product_name'),
        slug: required(row.product_slug, 'product_slug'),
        subtitle: row.product_subtitle ?? '',
        description: row.product_description ?? '',
        image: image?.image_url ?? presentation.image,
        imageAlt: image?.alt_text ?? presentation.imageAlt,
        requiresVendorSelection: required(row.product_requires_vendor_selection, 'product_requires_vendor_selection'),
        productType: required(row.product_type, 'product_type'),
        featured: presentation.featured ?? false,
        ...(presentation.breakfastBoxIncluded === undefined
          ? {}
          : { breakfastBoxIncluded: presentation.breakfastBoxIncluded }),
        variants: [],
      };
      productMap.set(productId, product);
    }

    const variant: ProductVariantItem = {
      id: required(row.variant_id, 'variant_id'),
      productId,
      variantName: required(row.variant_name, 'variant_name'),
      brand: row.variant_brand ?? 'Dairybuy',
      packSize: required(row.variant_pack_size, 'variant_pack_size'),
      packUnit: required(row.variant_pack_unit, 'variant_pack_unit'),
      unitQuantity: Number(required(row.variant_unit_quantity, 'variant_unit_quantity')),
      // Internal costs are intentionally absent from the public database view.
      purchasePricePaise: 0,
      sheetDeliveryComponentPaise: 0,
      finalPricePaise: row.variant_final_price_paise ?? 0,
      // Owner-confirmed launch policy: all active catalogue variants are fully
      // stocked and remain orderable. Do not expose zero-stock/unavailable states.
      isOrderable: row.variant_is_orderable === true,
    };
    (product.variants as ProductVariantItem[]).push(variant);
  }

  const categories: CategoryMeta[] = [
    { id: 'all', label: 'All Essentials', description: 'Everything for your daily kitchen' },
    ...Array.from(categoryMap.values()),
  ];
  const products = Array.from(productMap.values()).map((product) => ({
    ...product,
    variants: [...product.variants].sort(
      (a, b) => a.unitQuantity - b.unitQuantity || a.variantName.localeCompare(b.variantName),
    ),
  }));

  return { categories, products };
}

export async function getDatabaseCatalogue(
  supabase: CatalogueQueryClient,
  requestedCategory: ProductCategory = 'all',
): Promise<{ categories: CategoryMeta[]; products: ProductItem[] }> {
  let query = supabase
    .from('public_catalogue')
    .select(
      'category_id, category_name, category_slug, category_description, category_display_order, product_id, product_name, product_slug, product_subtitle, product_description, product_type, product_requires_vendor_selection, variant_id, variant_name, variant_brand, variant_pack_size, variant_pack_unit, variant_unit_quantity, variant_final_price_paise, variant_is_orderable',
    )
    .order('category_display_order', { ascending: true })
    .order('product_name', { ascending: true })
    .order('variant_name', { ascending: true });

  if (requestedCategory !== 'all') {
    query = query.eq('category_id', requestedCategory);
  }

  const { data, error } = await query;
  if (error) throw error;

  const productIds = [...new Set((data ?? []).flatMap((row) => row.product_id ? [row.product_id] : []))];
  const imageResult = productIds.length
    ? await supabase.from('product_images')
        .select('product_id,image_url,alt_text,is_primary,display_order')
        .in('product_id', productIds)
        .order('is_primary', { ascending: false })
        .order('display_order', { ascending: true })
    : { data: [], error: null };
  if (imageResult.error) throw imageResult.error;

  return mapPublicCatalogueRows(data ?? [], imageResult.data ?? []);
}
