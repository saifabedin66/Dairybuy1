BEGIN;

-- Owner-approved storefront taxonomy:
-- Three milk choices remain Cow Milk, Buffalo Milk and Canteen Milk.
-- Firni is its own customer-facing category, not a generic Sweets/Dairy Products bucket.
UPDATE public.categories
SET name = 'Milk',
    slug = 'milk',
    description = 'Cow and buffalo milk from local vendors'
WHERE id = 'milk';

INSERT INTO public.categories (id, name, slug, description, display_order, is_active)
VALUES ('firni', 'Firni', 'firni', 'Traditional creamy Kolkata Firni', 8, TRUE)
ON CONFLICT (id) DO UPDATE
SET name = EXCLUDED.name,
    slug = EXCLUDED.slug,
    description = EXCLUDED.description,
    display_order = EXCLUDED.display_order,
    is_active = EXCLUDED.is_active;

UPDATE public.products
SET category_id = 'firni',
    name = 'Firni',
    subtitle = 'Slow-cooked creamy rice dessert'
WHERE id = 'sweet-firni';

UPDATE public.products
SET name = 'Cow Milk',
    subtitle = '500 ml & 1 L from local Kolkata milk vendors'
WHERE id = 'milk-cow';

UPDATE public.products
SET name = 'Buffalo Milk',
    subtitle = 'Rich buffalo milk from local Kolkata vendors'
WHERE id = 'milk-buffalo';

COMMIT;
