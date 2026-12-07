-- P7.3 product reporting contract: frozen snapshots, split order/subscription cohorts and Primary Admin boundary.
BEGIN;
SELECT extensions.plan(11);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NOT NULL,
  'Primary Admin product summary RPC exists'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
        FROM pg_proc WHERE oid=to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)')) END,
  'private implementation is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
        FROM pg_proc WHERE oid=to_regprocedure('public.get_admin_reporting_product_summary(date,date,uuid,uuid)')) END,
  'public wrapper is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE has_function_privilege('authenticated',to_regprocedure('public.get_admin_reporting_product_summary(date,date,uuid,uuid)'),'EXECUTE')
       AND NOT has_function_privilege('anon',to_regprocedure('public.get_admin_reporting_product_summary(date,date,uuid,uuid)'),'EXECUTE')
  END,
  'only authenticated callers can reach the guarded public wrapper'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('auth.uid()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
       AND position('private.is_admin_or_owner()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
  END,
  'private implementation enforces Primary Admin identity'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('Asia/Kolkata' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
       AND position('p_to_date - p_from_date > 366' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
  END,
  'creation cohorts use Kolkata business dates and a bounded 367-day range'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('product_name_snapshot' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
       AND position('variant_name_snapshot' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
       AND position('public.products' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) = 0
  END,
  'product identity is read from immutable order-line and subscription-item snapshots, not current catalogue rows'
);
SELECT extensions.is(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN 'missing'
  ELSE pg_get_function_result(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)')) END,
  'TABLE(sales_channel text, product_name text, variant_name text, pack_size text, line_count bigint, item_quantity bigint, quantity_litres numeric, line_value_paise bigint, fallback_value_line_count bigint)',
  'RPC returns stable aggregate product metrics without customer PII'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('order_type = ''one_time''' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
       AND position('public.subscription_items' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
  END,
  'one-time order lines and subscription package lines remain separate sales channels'
);

SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('delivery_fee_paise' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
       AND position('GREATEST' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
  END,
  'one-time product value subtracts separately recorded delivery components without rewriting legacy snapshots'
);

SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('LIMIT 501' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_product_summary(date,date,uuid,uuid)'))) > 0
  END,
  'product aggregate query returns at most one row beyond the 500-row export cap for overflow detection'
);

SELECT * FROM extensions.finish();
ROLLBACK;
