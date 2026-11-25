-- Extend the immutable order-line arithmetic invariant to include the
-- one-time delivery component. Historical rows have delivery_fee_paise = 0.
-- The line total remains a complete immutable snapshot for order history.
ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS chk_order_item_calc;

ALTER TABLE public.order_items
  ADD CONSTRAINT chk_order_item_calc
  CHECK (
    total_price_paise =
      (unit_price_paise::bigint * quantity + delivery_fee_paise)::bigint
  );
