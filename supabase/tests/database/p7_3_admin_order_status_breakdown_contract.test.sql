-- P7.3 one-time order status breakdown security and shape contract.
BEGIN;
SELECT extensions.plan(9);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)') IS NOT NULL,
  'Primary Admin order status breakdown RPC exists'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure),
  'private implementation is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure),
  'public wrapper is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated',
    'public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon',
    'public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated',
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)','EXECUTE'),
  'only authenticated callers can reach the guarded public wrapper'
);
SELECT extensions.ok(
  position('auth.uid()' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0,
  'private implementation enforces Primary Admin identity'
);
SELECT extensions.ok(
  position('Asia/Kolkata' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('p_to_date - p_from_date > 366' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0,
  'created cohort uses Kolkata business dates and a bounded 367-day range'
);
SELECT extensions.ok(
  position('o.order_type = ''one_time''' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('GROUP BY o.status' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0,
  'breakdown groups one-time orders by current status and excludes subscriptions'
);
SELECT extensions.is(
  pg_get_function_result(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure
  ),
  'TABLE(order_status text, order_count bigint, gross_order_value_paise bigint)',
  'RPC returns status, count and integer-paise gross value without customer PII'
);
SELECT extensions.ok(
  position('subtotal_paise' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('delivery_fee_paise' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('wallet_applied_paise' IN pg_get_functiondef(
    'private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)'::regprocedure)) = 0,
  'gross order value uses historical subtotal plus delivery fee before wallet settlement'
);

SELECT * FROM extensions.finish();
ROLLBACK;
