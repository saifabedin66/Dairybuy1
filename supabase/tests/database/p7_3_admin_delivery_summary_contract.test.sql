-- P7.3 delivery summary contract: bounded date cohort, separate source channels and Primary Admin guard.
BEGIN;
SELECT extensions.plan(8);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NOT NULL,
  'public delivery summary RPC exists'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
        FROM pg_proc WHERE oid=to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)')) END,
  'private delivery summary is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
        FROM pg_proc WHERE oid=to_regprocedure('public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)')) END,
  'public wrapper has pinned search_path'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE has_function_privilege('authenticated',to_regprocedure('public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'),'EXECUTE')
       AND NOT has_function_privilege('anon',to_regprocedure('public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'),'EXECUTE')
  END,
  'only authenticated callers can reach the guarded wrapper'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('auth.uid()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
       AND position('private.is_admin_or_owner()' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
  END,
  'private implementation enforces Primary Admin identity'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('p_to_date - p_from_date > 366' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
       AND position('p_from_date' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
  END,
  'delivery cohort uses a bounded inclusive date range'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('public.orders' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
       AND position('public.subscription_deliveries' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
       AND position('o.order_type = ''one_time''' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
  END,
  'one-time and subscription delivery sources remain separate'
);
SELECT extensions.ok(
  CASE WHEN to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)') IS NULL THEN false
  ELSE position('d.status::text' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) > 0
       AND position('skipped' IN pg_get_functiondef(to_regprocedure('private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)'))) = 0
  END,
  'subscription source statuses are preserved without relabelling skipped as cancelled'
);

SELECT * FROM extensions.finish();
ROLLBACK;
