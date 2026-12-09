-- Preserve exact 250 ml precision on order snapshots and permit only the
-- three non-orderable first-order gift SKUs to use a 0.25 L snapshot.
BEGIN;

ALTER TABLE public.order_items
  ALTER COLUMN quantity_litres TYPE numeric(4,2)
  USING quantity_litres::numeric(4,2);

ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS chk_order_items_quantity_litres;

ALTER TABLE public.order_items
  ADD CONSTRAINT chk_order_items_quantity_litres CHECK (
    quantity_litres IS NULL
    OR (
      quantity_litres >= 0.5
      AND quantity_litres <= 10
      AND quantity_litres * 2 = pg_catalog.trunc(quantity_litres * 2)
    )
    OR (
      product_variant_id IN (
        'milk-cow-250ml-free',
        'milk-buffalo-250ml-free',
        'milk-canteen-250ml-free'
      )
      AND quantity = 1
      AND quantity_litres = 0.25
    )
  );

COMMENT ON COLUMN public.order_items.quantity_litres IS
  'Exact two-decimal litre snapshot; ordinary milk lines remain 0.5–10 L in 0.5 L steps, while the three fixed 250 ml first-order gift SKUs may snapshot exactly 0.25 L.';

COMMIT;
