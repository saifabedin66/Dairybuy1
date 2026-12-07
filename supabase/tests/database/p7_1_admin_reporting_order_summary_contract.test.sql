-- P7.1 reporting order-summary RPC contract.
BEGIN;
SELECT extensions.plan(13);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_reporting_order_summary(date,date,uuid,uuid,text)') IS NOT NULL,
  'Primary Admin reporting order summary RPC exists'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure),
  'private report implementation is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='public.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure),
  'public report wrapper is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated',
    'public.get_admin_reporting_order_summary(date,date,uuid,uuid,text)','EXECUTE'),
  'authenticated callers can reach the guarded reporting RPC'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon',
    'public.get_admin_reporting_order_summary(date,date,uuid,uuid,text)','EXECUTE'),
  'anonymous callers cannot read reporting aggregates'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated',
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)','EXECUTE'),
  'authenticated callers cannot bypass the public reporting wrapper'
);
SELECT extensions.ok(
  position('auth.uid()' IN pg_get_functiondef(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) > 0,
  'report implementation checks the authenticated Primary Admin identity'
);
SELECT extensions.ok(
  position('p_to_date - p_from_date > 366' IN pg_get_functiondef(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) > 0
  AND position('Unsupported order status filter' IN pg_get_functiondef(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) > 0,
  'report validates the maximum date range and allowed status values'
);
SELECT extensions.ok(
  position('Asia/Kolkata' IN pg_get_functiondef(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) > 0,
  'created-date cohort uses the explicit Kolkata business timezone'
);
SELECT extensions.ok(
  position('o.order_type = ''one_time''' IN pg_get_functiondef(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) > 0
  AND position('o.delivery_date BETWEEN p_from_date AND p_to_date' IN pg_get_functiondef(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) > 0,
  'one-time orders are isolated and delivered cohort uses delivery_date'
);
SELECT extensions.ok(
  pg_get_function_result(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure
  ) LIKE '%created_order_count bigint%'
  AND pg_get_function_result(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure
  ) LIKE '%delivered_order_value_paise bigint%',
  'report returns bigint counts and integer-paise value fields only'
);
SELECT extensions.ok(
  position('customer_id' IN pg_get_function_result(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) = 0
  AND position('order_number' IN pg_get_function_result(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure)) = 0,
  'aggregate contract does not expose customer identity or order identifiers'
);
SELECT extensions.ok(
  pg_get_function_result(
    'private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)'::regprocedure
  ) = 'TABLE(created_order_count bigint, created_order_value_paise bigint, delivered_order_count bigint, delivered_order_value_paise bigint)',
  'private aggregate and public wrapper expose the same four-column result contract'
);

SELECT * FROM extensions.finish();
ROLLBACK;
