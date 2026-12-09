-- First-order 250 ml complimentary milk offer foundation and COD policy.
BEGIN;
SELECT extensions.plan(16);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.first_order_milk_offer_config
    WHERE id = 1 AND max_claims = 100 AND NOT is_enabled
  ),
  'offer starts disabled with a hard cap of 100 until customer UX is verified'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.product_variants
   WHERE id IN ('milk-cow-250ml-free','milk-buffalo-250ml-free')
     AND unit_quantity = 0.25 AND NOT is_orderable
     AND final_price_paise = 0),
  2,
  'cow and buffalo 250 ml gift SKUs exist but cannot be purchased directly'
);

SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.first_order_milk_offer_config'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.first_order_milk_offer_selections'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.first_order_milk_offer_claims'::regclass),
  'offer configuration, selections and claims are protected by RLS'
);

SELECT extensions.ok(
  NOT has_table_privilege('anon','public.first_order_milk_offer_config','SELECT')
  AND NOT has_table_privilege('authenticated','public.first_order_milk_offer_config','SELECT')
  AND NOT has_table_privilege('authenticated','public.first_order_milk_offer_claims','SELECT')
  AND has_table_privilege('service_role','public.first_order_milk_offer_claims','SELECT'),
  'offer claims and configuration are server-only'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)','EXECUTE')
  AND NOT has_function_privilege('anon','public.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)','EXECUTE')
  AND NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)'::regprocedure),
  'offer selection is an authenticated SECURITY INVOKER wrapper'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','private.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)','EXECUTE')
  AND NOT has_function_privilege('anon','private.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)','EXECUTE')
  AND (SELECT prosecdef FROM pg_proc WHERE oid='private.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)'::regprocedure),
  'private offer selection implementation is authenticated and SECURITY DEFINER'
);

SELECT extensions.ok(
  pg_get_functiondef('private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure)
    ILIKE '%WHERE NOT l.is_milk%'
  AND pg_get_functiondef('private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure)
    NOT ILIKE '%l.one_variant_id%'
  AND pg_get_functiondef('private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure)
    ILIKE '%first_order_milk_offer_claims%',
  'COD transaction skips physical stock reservation for centrally supplied milk and includes transactional offer claims'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.orders'::regclass
      AND tgname='trg_orders_release_first_order_milk_offer'
      AND NOT tgisinternal
  ),
  'cancelled or failed first orders release their reserved offer claim'
);

SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE'),
  'COD transaction keeps its existing public/private privilege boundary'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.product_variants
    WHERE id = 'milk-canteen-250ml-free'
      AND product_id = 'milk-canteen'
      AND unit_quantity = 0.25
      AND NOT is_orderable
      AND final_price_paise = 0
  ),
  'canteen 250 ml gift SKU exists but cannot be purchased directly'
);

SELECT extensions.ok(
  pg_get_functiondef('private.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)'::regprocedure)
    ILIKE '%canteen%'
  AND pg_get_functiondef('private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure)
    ILIKE '%milk-canteen-250ml-free%',
  'authenticated offer selection and atomic COD redemption support canteen milk'
);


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
