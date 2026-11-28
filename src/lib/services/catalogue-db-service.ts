import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/supabase/types';
import type {
  CategoryMeta,
  ProductCategory,
  ProductItem,
  ProductVariantItem,
} from '@/lib/services/catalogue-service';

type PublicCatalogueRow = Database['public']['Views']['public_catalogue']['Row'];
export type CatalogueQueryClient = SupabaseClient<Database>;

const CATEGORY_IDS = new Set<ProductCategory>([
  'milk', 'canteen-milk', 'ghee', 'butter', 'cheese', 'doi', 'sweets',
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
  availableStockByVariant?: ReadonlyMap<string, number>,
): { categories: CategoryMeta[]; products: ProductItem[] } {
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
      product = {
        id: productId,
        categoryId: categoryId as ProductCategory,
        name: required(row.product_name, 'product_name'),
        slug: required(row.product_slug, 'product_slug'),
        subtitle: row.product_subtitle ?? '',
        description: row.product_description ?? '',
        image: presentation.image,
        imageAlt: presentation.imageAlt,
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
      // Centrally supplied milk is not constrained by the physical stock ledger.
      // Grocery/dairy SKUs are orderable only when at least one active service area
      // has free stock after reservations and safety stock.
      isOrderable: row.variant_is_orderable === true && (
        row.product_type !== 'grocery_dairy' ||
        availableStockByVariant === undefined ||
        (availableStockByVariant.get(row.variant_id ?? '') ?? 0) > 0
      ),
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

  const rows = data ?? [];
  const physicalVariantIds = [...new Set(rows
    .filter((row) => row.product_type === 'grocery_dairy')
    .map((row) => row.variant_id)
    .filter((id): id is string => Boolean(id)))];

  // If inventory cannot be verified, fail closed for physical grocery SKUs while
  // keeping centrally supplied milk available. Production currently has one active
  // service area; stock is aggregated across active areas until area-specific
  // catalogue selection is introduced.
  const availableStockByVariant = new Map<string, number>();
  if (physicalVariantIds.length > 0) {
    const { data: areas, error: areaError } = await supabase
      .from('service_areas')
      .select('id')
      .eq('is_active', true);

    if (areaError) {
      console.error('[catalogue] Unable to verify active service areas; physical products will be unavailable.', areaError);
    } else {
      const areaIds = (areas ?? []).map((area) => area.id);
      if (areaIds.length > 0) {
        const { data: stockRows, error: stockError } = await supabase
          .from('inventory')
          .select('product_variant_id,available_stock,reserved_stock,safety_stock')
          .in('product_variant_id', physicalVariantIds)
          .in('service_area_id', areaIds);

        if (stockError) {
          console.error('[catalogue] Unable to verify physical inventory; physical products will be unavailable.', stockError);
        } else {
          for (const stock of stockRows ?? []) {
            const freeStock = Math.max(0, stock.available_stock - stock.reserved_stock - stock.safety_stock);
            availableStockByVariant.set(
              stock.product_variant_id,
              (availableStockByVariant.get(stock.product_variant_id) ?? 0) + freeStock,
            );
          }
        }
      }
    }
  }

  return mapPublicCatalogueRows(rows, availableStockByVariant);
}
