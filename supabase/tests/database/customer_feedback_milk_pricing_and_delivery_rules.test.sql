BEGIN;
SELECT plan(14);

SELECT is(
  (SELECT count(*)::integer FROM public.vendor_prices
   WHERE is_current AND effective_to IS NULL
     AND vendor_id IN ('healthy-haryana','vip-pure','ghosh-dairy','canteen-milk-centre')),
  14,
  'all 14 current customer milk price records are present'
);

SELECT is(
  (SELECT count(*)::integer FROM public.vendor_prices
   WHERE is_current AND effective_to IS NULL
     AND vendor_id IN ('healthy-haryana','vip-pure','ghosh-dairy','canteen-milk-centre')
     AND delivery_fee_paise = 0
     AND total_customer_delivery_paise = price_per_delivery_paise
     AND plan_7_day_paise = price_per_delivery_paise * 7
     AND plan_30_day_paise = price_per_delivery_paise * 30),
  14,
  'milk customer rates include no additional delivery fee and plan totals multiply exactly'
);

SELECT is(
  (SELECT total_customer_delivery_paise FROM public.vendor_prices
   WHERE vendor_id='healthy-haryana' AND product_variant_id='milk-cow-500ml'
     AND milk_type='cow' AND is_current AND effective_to IS NULL),
  4100,
  'Healthy Haryana cow 500 ml is ₹41 per delivery'
);

SELECT is(
  (SELECT total_customer_delivery_paise FROM public.vendor_prices
   WHERE vendor_id='vip-pure' AND product_variant_id='milk-buffalo-1l'
     AND milk_type='buffalo' AND is_current AND effective_to IS NULL),
  9200,
  'VIP Pure buffalo 1 L is ₹92 per delivery'
);

SELECT is(
  (SELECT total_customer_delivery_paise FROM public.vendor_prices
   WHERE vendor_id='ghosh-dairy' AND product_variant_id='milk-buffalo-500ml'
     AND milk_type='buffalo' AND is_current AND effective_to IS NULL),
  5800,
  'Ghosh Dairy buffalo 500 ml is ₹58 per delivery'
);

SELECT is(
  (SELECT total_customer_delivery_paise FROM public.vendor_prices
   WHERE vendor_id='canteen-milk-centre' AND product_variant_id='milk-canteen-1l'
     AND milk_type='canteen' AND is_current AND effective_to IS NULL),
  5000,
  'Canteen Milk Centre 1 L is ₹50 per delivery'
);

SELECT is(
  (SELECT final_price_paise FROM public.product_variants WHERE id='milk-canteen-500ml'),
  2900,
  'public catalogue canteen 500 ml card displays ₹29'
);

SELECT is(
  (SELECT final_price_paise FROM public.product_variants WHERE id='milk-canteen-1l'),
  5000,
  'public catalogue canteen 1 L card displays ₹50'
);

SELECT is(
  (SELECT count(*)::integer FROM public.delivery_slots
   WHERE is_active AND (
     (slot_code='morning_slot' AND start_time=TIME '08:00' AND end_time=TIME '11:00'
       AND order_cutoff_time=TIME '07:00' AND cancellation_deadline_time=TIME '07:00')
     OR
     (slot_code='evening_slot' AND start_time=TIME '17:00' AND end_time=TIME '21:00'
       AND order_cutoff_time=TIME '16:00' AND cancellation_deadline_time=TIME '16:00')
   )),
  2,
  'delivery windows, order cutoffs and final cancellation deadlines match the customer rules'
);

SELECT ok(
  pg_catalog.strpos(
    pg_catalog.pg_get_functiondef(
      'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
    ),
    'v_discount:=8000'
  ) > 0,
  'subscription quote applies the ₹80 30-day package discount once'
);

SELECT ok(
  pg_catalog.strpos(
    pg_catalog.pg_get_functiondef(
      'private.generate_subscription_deliveries(date)'::regprocedure
    ),
    'THEN 200 ELSE 0'
  ) > 0,
  'generated subscription deliveries preserve the ₹2-per-day 30-day promotion'
);

SELECT is(
  (SELECT value::text FROM public.app_settings WHERE key='delivery_fee_paise'),
  '0',
  'generic delivery fee setting is zero'
);

SELECT ok(
  pg_catalog.strpos(
    pg_catalog.pg_get_functiondef(
      'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
    ),
    'v_price:=v_variant.final_price_paise;'
  ) > 0
  AND pg_catalog.strpos(
    pg_catalog.pg_get_functiondef(
      'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
    ),
    'v_fee:=0;'
  ) > 0,
  'COD catalogue lines preserve the final customer price with FREE delivery'
);

SELECT ok(
  pg_catalog.strpos(
    pg_catalog.pg_get_functiondef('private.validate_cart_item_snapshot()'::regprocedure),
    'NEW.unit_price_paise IS DISTINCT FROM v_final_price'
  ) > 0
  AND pg_catalog.strpos(
    pg_catalog.pg_get_functiondef('private.validate_cart_item_snapshot()'::regprocedure),
    'NEW.delivery_fee_paise IS DISTINCT FROM 0'
  ) > 0,
  'cart trigger accepts final catalogue price snapshots with FREE delivery'
);

SELECT * FROM finish();
ROLLBACK;
