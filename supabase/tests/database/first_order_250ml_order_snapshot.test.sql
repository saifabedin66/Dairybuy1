-- First-order 250 ml gift order-item precision and constraint regression.
BEGIN;
SELECT extensions.plan(5);

SELECT extensions.is(
  (SELECT numeric_scale::integer
   FROM information_schema.columns
   WHERE table_schema='public' AND table_name='order_items'
     AND column_name='quantity_litres'),
  2,
  'order item litre snapshots preserve 250 ml precision'
);

SELECT extensions.ok(
  pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_items_quantity_litres'
  )) ILIKE '%0.25%'
  AND pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_items_quantity_litres'
  )) ILIKE '%milk-cow-250ml-free%'
  AND pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_items_quantity_litres'
  )) ILIKE '%milk-buffalo-250ml-free%'
  AND pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_items_quantity_litres'
  )) ILIKE '%milk-canteen-250ml-free%',
  'only the three fixed 250 ml gift SKUs receive the 0.25 L exception'
);

SELECT extensions.ok(
  pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_items_quantity_litres'
  )) ILIKE '%quantity_litres >= 0.5%'
  AND pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_items_quantity_litres'
  )) ILIKE '%quantity_litres <= (10)%',
  'ordinary milk order lines retain the existing 0.5–10 L bounds'
);

SELECT extensions.ok(
  pg_get_constraintdef((
    SELECT oid FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_items_quantity_litres'
  )) ILIKE '%quantity = 1%',
  'the gift exception is limited to exactly one complimentary pack'
);

SELECT extensions.ok(
  (SELECT count(*) = 3
   FROM public.product_variants
   WHERE id IN (
     'milk-cow-250ml-free',
     'milk-buffalo-250ml-free',
     'milk-canteen-250ml-free'
   )
   AND unit_quantity = 0.25
   AND final_price_paise = 0
   AND NOT is_orderable),
  'all three 250 ml gift SKUs remain zero-priced and non-orderable as standalone products'
);

SELECT * FROM extensions.finish();
ROLLBACK;
