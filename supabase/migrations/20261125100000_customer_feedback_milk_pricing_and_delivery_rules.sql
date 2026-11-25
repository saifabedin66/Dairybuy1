-- Customer feedback pricing and delivery policy correction.
-- Prices are the complete customer amount per delivery; no extra delivery fee is added.
BEGIN;

-- Close the previous price versions; keep their audit history intact.
UPDATE public.vendor_prices
SET is_current = FALSE,
    effective_to = pg_catalog.now()
WHERE is_current = TRUE
  AND effective_to IS NULL
  AND vendor_id IN ('healthy-haryana','vip-pure','ghosh-dairy','canteen-milk-centre');

-- Insert the 14 exact current rates supplied in the updated milk pricing screenshots.
-- plan totals are the undiscounted per-delivery price × 7 / × 30. The existing ₹60
-- 30-day subscription promotion remains applied by the quote and daily delivery functions.
INSERT INTO public.vendor_prices (
  vendor_id, product_variant_id, milk_type,
  price_per_delivery_paise, plan_7_day_paise, plan_30_day_paise,
  delivery_fee_paise, total_customer_delivery_paise,
  effective_from, effective_to, is_current
) VALUES
  ('healthy-haryana','milk-cow-500ml','cow',4100,28700,123000,0,4100,pg_catalog.now(),NULL,TRUE),
  ('healthy-haryana','milk-cow-1l','cow',7800,54600,234000,0,7800,pg_catalog.now(),NULL,TRUE),
  ('healthy-haryana','milk-buffalo-500ml','buffalo',4100,28700,123000,0,4100,pg_catalog.now(),NULL,TRUE),
  ('healthy-haryana','milk-buffalo-1l','buffalo',7800,54600,234000,0,7800,pg_catalog.now(),NULL,TRUE),
  ('vip-pure','milk-cow-500ml','cow',4800,33600,144000,0,4800,pg_catalog.now(),NULL,TRUE),
  ('vip-pure','milk-cow-1l','cow',9200,64400,276000,0,9200,pg_catalog.now(),NULL,TRUE),
  ('vip-pure','milk-buffalo-500ml','buffalo',4800,33600,144000,0,4800,pg_catalog.now(),NULL,TRUE),
  ('vip-pure','milk-buffalo-1l','buffalo',9200,64400,276000,0,9200,pg_catalog.now(),NULL,TRUE),
  ('ghosh-dairy','milk-cow-500ml','cow',5300,37100,159000,0,5300,pg_catalog.now(),NULL,TRUE),
  ('ghosh-dairy','milk-cow-1l','cow',10000,70000,300000,0,10000,pg_catalog.now(),NULL,TRUE),
  ('ghosh-dairy','milk-buffalo-500ml','buffalo',5800,40600,174000,0,5800,pg_catalog.now(),NULL,TRUE),
  ('ghosh-dairy','milk-buffalo-1l','buffalo',11300,79100,339000,0,11300,pg_catalog.now(),NULL,TRUE),
  ('canteen-milk-centre','milk-canteen-500ml','canteen',2900,20300,87000,0,2900,pg_catalog.now(),NULL,TRUE),
  ('canteen-milk-centre','milk-canteen-1l','canteen',5000,35000,150000,0,5000,pg_catalog.now(),NULL,TRUE);

-- Keep the public catalogue cards aligned with the single-vendor canteen rates.
-- The public catalogue variant stores the final customer price as its base because the
-- existing price-component constraint requires base + component = final. Purchase and
-- margin figures from the source sheet remain internal and are not shown to customers.
UPDATE public.product_variants
SET purchase_price_paise = 2900,
    sheet_delivery_component_paise = 0,
    final_price_paise = 2900
WHERE id = 'milk-canteen-500ml';

UPDATE public.product_variants
SET purchase_price_paise = 5000,
    sheet_delivery_component_paise = 0,
    final_price_paise = 5000
WHERE id = 'milk-canteen-1l';

-- Free delivery is reflected in both settings and the database delivery slots.
UPDATE public.app_settings
SET value = '0'::jsonb,
    description = 'Free delivery. The supplied milk per-delivery customer prices are final and include no extra delivery charge.',
    updated_at = pg_catalog.now()
WHERE key = 'delivery_fee_paise';

UPDATE public.delivery_slots
SET label = 'Morning (8 AM - 11 AM)',
    start_time = TIME '08:00',
    end_time = TIME '11:00',
    order_cutoff_time = TIME '07:00',
    cancellation_deadline_time = TIME '07:30'
WHERE slot_code = 'morning_slot';

UPDATE public.delivery_slots
SET label = 'Evening (5 PM - 9 PM)',
    start_time = TIME '17:00',
    end_time = TIME '21:00',
    order_cutoff_time = TIME '16:00',
    cancellation_deadline_time = TIME '16:30'
WHERE slot_code = 'evening_slot';



-- Current customer pricing is final-price based with FREE delivery. Keep the
-- transactional COD RPC authoritative, but do not add legacy line delivery fees.
DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  ) INTO v_definition;

  -- The function has had a schema-qualified GREATEST in one environment.
  -- Accept either exact source form, but fail closed if neither is present.
  v_old := 'v_delivery_total:=pg_catalog.greatest(v_delivery_total,v_fee);';
  v_new := 'v_delivery_total:=0;';
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    v_old := 'v_delivery_total:=greatest(v_delivery_total,v_fee);';
  END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'COD free-delivery calculation anchor missing; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition,v_old,v_new);

  EXECUTE v_definition;
END;
$migration$;

-- Guard exact row count and pricing integrity before commit.
DO $validation$
BEGIN
  IF (SELECT count(*) FROM public.vendor_prices
      WHERE is_current AND effective_to IS NULL
        AND vendor_id IN ('healthy-haryana','vip-pure','ghosh-dairy','canteen-milk-centre')) <> 14 THEN
    RAISE EXCEPTION 'Expected exactly 14 current milk pricing rows';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.vendor_prices
    WHERE is_current AND effective_to IS NULL
      AND vendor_id IN ('healthy-haryana','vip-pure','ghosh-dairy','canteen-milk-centre')
      AND (delivery_fee_paise <> 0
        OR total_customer_delivery_paise <> price_per_delivery_paise
        OR plan_7_day_paise <> price_per_delivery_paise * 7
        OR plan_30_day_paise <> price_per_delivery_paise * 30)
  ) THEN
    RAISE EXCEPTION 'Milk price rows do not match the approved per-delivery pricing contract';
  END IF;
  IF (SELECT count(*) FROM public.delivery_slots
      WHERE is_active AND (
        (slot_code='morning_slot' AND start_time=TIME '08:00' AND end_time=TIME '11:00'
          AND order_cutoff_time=TIME '07:00' AND cancellation_deadline_time=TIME '07:30')
        OR
        (slot_code='evening_slot' AND start_time=TIME '17:00' AND end_time=TIME '21:00'
          AND order_cutoff_time=TIME '16:00' AND cancellation_deadline_time=TIME '16:30')
      )) <> 2 THEN
    RAISE EXCEPTION 'Delivery windows or cutoffs do not match customer-approved rules';
  END IF;
END;
$validation$;

COMMIT;
