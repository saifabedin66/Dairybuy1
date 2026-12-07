-- P7.3 subscription reporting RPC security, source and shape contract.
BEGIN;
SELECT extensions.plan(10);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_reporting_subscription_summary(date,date,uuid,uuid)') IS NOT NULL,
  'Primary Admin subscription summary RPC exists'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure),
  'private implementation is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='public.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure),
  'public wrapper is SECURITY DEFINER with pinned search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated',
    'public.get_admin_reporting_subscription_summary(date,date,uuid,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon',
    'public.get_admin_reporting_subscription_summary(date,date,uuid,uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated',
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)','EXECUTE'),
  'only authenticated callers can reach the guarded public wrapper'
);
SELECT extensions.ok(
  position('auth.uid()' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'private implementation enforces Primary Admin identity'
);
SELECT extensions.ok(
  position('Asia/Kolkata' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('p_to_date - p_from_date > 366' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'timestamp cohorts use Kolkata business dates and a bounded 367-day range'
);
SELECT extensions.is(
  pg_get_function_result(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure
  ),
  'TABLE(subscription_count bigint, active_count bigint, paused_count bigint, cancelled_count bigint, completed_count bigint, pending_payment_count bigint, legacy_subscription_count bigint, prepaid_subscription_count bigint, package_cod_collection_count bigint, package_cod_collected_paise bigint, delivery_count bigint, scheduled_delivery_count bigint, assigned_delivery_count bigint, out_for_delivery_delivery_count bigint, delivered_delivery_count bigint, skipped_delivery_count bigint, failed_delivery_count bigint, wallet_refund_credit_count bigint, wallet_refund_credit_paise bigint)',
  'RPC returns bounded aggregate metrics without customer PII'
);
SELECT extensions.ok(
  position('public.subscriptions' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('public.subscription_deliveries' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('public.subscription_package_cash_collections' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'subscription lifecycle, delivery and package cash metrics use their authoritative tables'
);
SELECT extensions.ok(
  position('s.billing_model = ''prepaid_package_cod''' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('public.subscription_package_cash_collections' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'package COD is sourced from one authoritative prepaid subscription collection'
);
SELECT extensions.ok(
  position('w.direction = ''credit''' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('w.source_type = ''subscription_refund''' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('r.status = ''approved''' IN pg_get_functiondef(
    'private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'wallet refund totals include only approved immutable wallet credits, never cash payout'
);

SELECT * FROM extensions.finish();
ROLLBACK;
