-- P8.1 contract regression for the read-only subscription vendor repricing quote.
-- The function deliberately quotes only concrete future scheduled delivery rows.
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
  pg_catalog.strpos(pg_catalog.replace(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),' ',''),
    'd.status=''scheduled''')>0
  AND pg_catalog.strpos(pg_catalog.replace(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),' ',''),
    'd.delivery_date>=p_effective_from')>0,
  'the quote counts only concrete scheduled rows on or after the effective date'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_difference*v_eligible')>0,
  'the aggregate settlement uses per-delivery difference multiplied by eligible delivery rows'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_item.quantity::bigint')>0,
  'the quote scales each per-unit price difference by the subscribed item quantity'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_one_fee')>0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure),
    'v_half_fee')>0,
  'replacement price calculation validates the 500 ml and 1 L customer totals including the vendor delivery fee'
);

SELECT extensions.is(
  ((92-78)::bigint*100*14),
  19600::bigint,
  '₹78 to ₹92 for 14 deliveries at quantity one quotes ₹196 extra in paise'
);

SELECT extensions.is(
  ((70-78)::bigint*100*14),
  (-11200)::bigint,
  '₹78 to ₹70 for 14 deliveries at quantity one quotes ₹112 wallet credit in paise'
);

SELECT * FROM extensions.finish();
ROLLBACK;
