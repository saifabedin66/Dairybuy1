BEGIN;

-- Owner-approved storefront taxonomy correction:
-- Milk choices are Cow Milk, Buffalo Milk and Canteen Milk only.
-- Remove the generic "Fresh Milk" category label and keep Firni under Dairy Products.
UPDATE public.categories
SET name = 'Milk',
    slug = 'milk',
    description = 'Cow and buffalo milk from local vendors'
WHERE id = 'milk';

UPDATE public.categories
SET name = 'Dairy Products',
    slug = 'dairy-products',
    description = 'Dairy products including traditional Kolkata Firni'
WHERE id = 'sweets';

UPDATE public.products
SET name = 'Cow Milk',
    subtitle = '500 ml & 1 L from local Kolkata milk vendors'
WHERE id = 'milk-cow';

UPDATE public.products
SET name = 'Buffalo Milk',
    subtitle = 'Rich buffalo milk from local Kolkata vendors'
WHERE id = 'milk-buffalo';

COMMIT;
