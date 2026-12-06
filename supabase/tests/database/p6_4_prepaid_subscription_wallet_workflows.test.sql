-- P6.4 workflow contract: package collection, frozen day allocations and wallet refund boundary.
BEGIN;
SELECT extensions.plan(23);

SELECT extensions.ok(to_regprocedure('public.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)') IS NOT NULL,
  'Primary Admin package COD collection RPC exists');
SELECT extensions.ok(to_regprocedure('public.request_subscription_refund(uuid,integer,text,uuid)') IS NOT NULL,
  'customer subscription refund request RPC exists');
SELECT extensions.ok(to_regprocedure('public.review_subscription_refund(uuid,text,text)') IS NOT NULL,
  'Primary Admin refund review RPC exists');

SELECT extensions.ok(has_function_privilege('authenticated',
  'public.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon',
  'public.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)','EXECUTE'),
  'package cash collection is callable only by authenticated sessions');
SELECT extensions.ok(has_function_privilege('authenticated',
  'public.request_subscription_refund(uuid,integer,text,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon',
  'public.request_subscription_refund(uuid,integer,text,uuid)','EXECUTE'),
  'refund requests are callable only by authenticated sessions');
SELECT extensions.ok(has_function_privilege('authenticated',
  'public.review_subscription_refund(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon',
  'public.review_subscription_refund(uuid,text,text)','EXECUTE'),
  'refund decisions are callable only by authenticated sessions and guarded in the function');

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc WHERE oid='private.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)'::regprocedure),
  'package collection implementation is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc WHERE oid='private.request_subscription_refund(uuid,integer,text,uuid)'::regprocedure),
  'refund request implementation is SECURITY DEFINER with pinned search_path');
SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc WHERE oid='private.review_subscription_refund(uuid,text,text)'::regprocedure),
  'refund approval implementation is SECURITY DEFINER with pinned search_path');

SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_mark_new_subscription_billing_model' AND NOT tgisinternal),
  'new COD subscriptions are explicitly tagged with the prepaid billing model');
SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_create_day_allocations' AND NOT tgisinternal),
  'subscription-level COD payment freezes daily package allocations');
SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_apply_day_allocation_to_delivery' AND NOT tgisinternal),
  'generated delivery rows use frozen per-day allocations');
SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_apply_day_allocation_to_order' AND NOT tgisinternal),
  'fulfilment order totals use frozen per-day allocations');
SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_suppress_daily_cod_payment' AND NOT tgisinternal),
  'prepaid subscription deliveries do not create separate daily COD receivables');
SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_sync_day_allocation_status' AND NOT tgisinternal),
  'delivered and skipped delivery events update allocation state');
SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_mark_skipped_allocation' AND NOT tgisinternal),
  'skip records make the matching day refundable');
SELECT extensions.ok(EXISTS (
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_cancel_remaining_allocations' AND NOT tgisinternal),
  'full cancellation makes remaining scheduled allocations refundable');

SELECT extensions.ok(
  position('private.is_admin_or_owner()' IN pg_get_functiondef(
    'private.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)'::regprocedure))>0
  AND position('amount_paise' IN pg_get_functiondef(
    'private.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)'::regprocedure))>0,
  'package collection is Primary Admin-only and uses the authoritative subscription payment amount');
SELECT extensions.ok(
  position('status=''captured''' IN pg_get_functiondef(
    'private.review_subscription_refund(uuid,text,text)'::regprocedure))>0
  AND position('subscription_package_cash_collections' IN pg_get_functiondef(
    'private.review_subscription_refund(uuid,text,text)'::regprocedure))>0,
  'refund approval requires captured COD payment and a persisted package collection');
SELECT extensions.ok(
  position('rr.status=''pending''' IN pg_get_functiondef(
    'private.request_subscription_refund(uuid,integer,text,uuid)'::regprocedure))>0
  AND position('allocated_refund_paise' IN pg_get_functiondef(
    'private.request_subscription_refund(uuid,integer,text,uuid)'::regprocedure))>0,
  'pending requests reserve exact day allocation value against duplicate over-refunds');
SELECT extensions.ok(
  position('customer_wallet_transactions' IN pg_get_functiondef(
    'private.review_subscription_refund(uuid,text,text)'::regprocedure))>0
  AND position('direction' IN pg_get_functiondef(
    'private.review_subscription_refund(uuid,text,text)'::regprocedure))>0,
  'approved refunds credit the append-only wallet ledger');
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.customer_wallet_transactions','INSERT')
  AND NOT has_table_privilege('authenticated','public.customer_wallet_transactions','UPDATE')
  AND NOT has_table_privilege('authenticated','public.customer_wallet_transactions','DELETE'),
  'customers cannot directly mutate wallet credits or debits');
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.customer_wallet_transactions'::regclass
    AND conname='customer_wallet_transactions_source_type_check')
  AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.customer_wallet_transactions'::regclass
    AND pg_get_constraintdef(oid) ILIKE '%withdraw%'),
  'wallet ledger has no withdrawal source');

SELECT * FROM extensions.finish();
ROLLBACK;
