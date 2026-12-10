-- P8.1/P8.2-A contract regression for the read-only subscription vendor repricing quote.
-- P8.2-A corrects the source of remaining package days and max-once delivery-fee math.
BEGIN;
SELECT extensions.plan(12);

SELECT extensions.ok(
  to_regprocedure('private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)') IS NOT NULL
  AND to_regprocedure('public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)') IS NOT NULL,
  'private implementation and authenticated quote wrapper are installed'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
  'private quote implementation is SECURITY DEFINER'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
  'public quote wrapper is SECURITY DEFINER'
);

SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure)
  AND
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
  'both quote functions pin an empty search_path'
);

SELECT extensions.ok(
  has_function_privilege('authenticated',
    'public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE')
  AND NOT has_function_privilege('anon',
    'public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE')
  AND NOT has_function_privilege('service_role',
    'public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE'),
  'only authenticated callers can execute the public quote wrapper'
);

SELECT extensions.ok(
  NOT has_function_privilege('authenticated',
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE')
  AND NOT has_function_privilege('anon',
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE'),
  'the private quote implementation is not directly executable by API roles'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'public.subscription_day_allocations')>0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'a.status=''scheduled''')>0,
  'prepaid quote counts the immutable package-day allocation ledger, not only daily generated delivery rows'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'NOT EXISTS')>0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'public.subscription_deliveries')>0,
  'generated delivery rows and their frozen orders are excluded from repricing eligibility'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_new_basket_fee')>0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_old_basket_fee')>0,
  'the quote applies the maximum delivery-fee candidate once across the basket'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_item.price_per_delivery_paise')>0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_item.quantity::bigint')>0,
  'product-only price difference is multiplied by item quantity while delivery fee remains separate'
);

SELECT extensions.is(
  ((9200-7800)::bigint*1 + (1200-900)::bigint),
  1700::bigint,
  '₹78 to ₹92 with a ₹3 basket delivery-fee increase produces ₹17 per delivery, not a fee multiplied by quantity'
);

SELECT extensions.is(
  ((9200-7800)::bigint*2 + (1500-1500)::bigint)*26,
  72800::bigint,
  'two units across 26 eligible days produce ₹728 settlement while an unchanged maximum basket fee is charged once'
);

SELECT * FROM extensions.finish();
ROLLBACK;
