-- Order-level maximum delivery-fee contract regression.
-- Verifies the installed SQL contract, snapshots, and privilege boundaries.
BEGIN;
SELECT extensions.plan(14);

SELECT extensions.ok(
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='orders' AND column_name='delivery_fee_paise'),
  'orders persist one order-level delivery fee'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='order_items' AND column_name='delivery_fee_paise'),
  'order items retain a deterministic fee allocation snapshot'
);
SELECT extensions.ok(
  position('v_delivery_total:=0;' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('greatest(v_delivery_total,v_fee)' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) = 0,
  'COD checkout enforces FREE delivery instead of adding legacy line fees'
);
SELECT extensions.ok(
  position('v_total:=v_subtotal+v_delivery_total' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('v_delivery_total:=0;' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0,
  'COD order total equals final item subtotal with FREE delivery'
);
SELECT extensions.ok(
  position('SET delivery_fee=0' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('SET delivery_fee=v_delivery_total' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0,
  'COD order-item snapshots retain zero delivery fee on every line'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc WHERE oid='private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure),
  'private COD implementation retains SECURITY DEFINER and empty search_path'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='subscriptions' AND column_name='delivery_fee_paise')
  AND EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='subscription_items' AND column_name='delivery_fee_per_delivery_paise')
  AND EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='subscription_deliveries' AND column_name='delivery_fee_paise'),
  'subscription, item, and delivery fee snapshots exist'
);
SELECT extensions.ok(
  position('v_delivery_fee:=CASE WHEN v_delivery_fee>=v_line_fee::bigint THEN v_delivery_fee ELSE v_line_fee::bigint END' IN
    replace(pg_get_functiondef(
      'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
    ),' ','')) > 0,
  'subscription quote selects the maximum line fee per delivery'
);
SELECT extensions.ok(
  position('v_delivery_fee:=v_delivery_fee*v_days' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  )) > 0,
  'subscription quote multiplies the one-per-delivery fee by plan duration'
);
SELECT extensions.ok(
  position('delivery_fee_paise' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0
  AND position('delivery_fee_per_delivery_paise' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0,
  'subscription checkout persists immutable fee snapshots'
);
SELECT extensions.ok(
  position('MAX(si.delivery_fee_per_delivery_paise)' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0,
  'delivery generator reads the maximum frozen item fee'
);
SELECT extensions.ok(
  position('v_delivery_fee::integer' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0
  AND position('delivery_fee_paise' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0,
  'generated delivery and order snapshots include one delivery fee'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc WHERE oid='private.generate_subscription_deliveries(date)'::regprocedure),
  'delivery generator retains SECURITY DEFINER and empty search_path'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.order_items'::regclass
      AND conname='chk_order_item_calc' AND convalidated)
  AND EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.subscriptions'::regclass
      AND conname='chk_subscription_price_snapshot' AND convalidated),
  'existing immutable price snapshot constraints remain validated'
);

SELECT * FROM extensions.finish();
ROLLBACK;
