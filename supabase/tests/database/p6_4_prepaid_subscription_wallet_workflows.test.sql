-- P6.4 workflow contract: package collection, frozen day allocations and wallet refund boundary.
BEGIN;
SELECT extensions.plan(32);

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
  SELECT 1 FROM pg_trigger WHERE tgname='p6_4_activate_prepaid_subscription' AND NOT tgisinternal),
  'trusted COD checkout audit events tag only new subscriptions as prepaid');
SELECT extensions.ok(
  position('v_payment.amount_paise/v_days' IN pg_get_functiondef(
    'private.p6_4_activate_prepaid_subscription()'::regprocedure))>0
  AND position('v_payment.amount_paise%v_days' IN pg_get_functiondef(
    'private.p6_4_activate_prepaid_subscription()'::regprocedure))>0,
  'package allocations use integer division and distribute the paise remainder deterministically');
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
  AND position('a.status IN (''cancelled'',''partially_refunded'')' IN pg_get_functiondef(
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

SELECT extensions.ok(to_regprocedure('public.create_cod_order_with_wallet(uuid,uuid,date,uuid,text,boolean)') IS NOT NULL,
  'one-time COD checkout has an opt-in wallet-aware RPC');
SELECT extensions.ok(has_function_privilege('authenticated',
  'public.create_cod_order_with_wallet(uuid,uuid,date,uuid,text,boolean)','EXECUTE')
  AND NOT has_function_privilege('anon',
  'public.create_cod_order_with_wallet(uuid,uuid,date,uuid,text,boolean)','EXECUTE'),
  'wallet-aware COD checkout is authenticated-only');
SELECT extensions.ok(EXISTS (SELECT 1 FROM information_schema.columns
  WHERE table_schema='public' AND table_name='orders' AND column_name='wallet_applied_paise'),
  'orders persist the wallet amount separately from the remaining COD payable');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_trigger
  WHERE tgname='p6_4_restore_wallet_on_cancelled_order' AND NOT tgisinternal),
  'cancelling a wallet-assisted unpaid order restores the wallet debit');
SELECT extensions.ok(
  position('least(v_wallet.balance_paise,v_order.total_paise)' IN pg_get_functiondef(
    'private.apply_customer_wallet_to_cod_order(uuid)'::regprocedure))>0
  AND position('source_type' IN pg_get_functiondef(
    'private.apply_customer_wallet_to_cod_order(uuid)'::regprocedure))>0,
  'wallet redemption is capped by the order payable and written to the wallet ledger');
SELECT extensions.ok(
  position('v_order.wallet_applied_paise>0' IN pg_get_functiondef(
    'private.cancel_customer_cod_order(uuid)'::regprocedure))>0
  AND position('v_order.total_paise=0' IN pg_get_functiondef(
    'private.cancel_customer_cod_order(uuid)'::regprocedure))>0,
  'fully wallet-paid COD orders retain safe pre-delivery cancellation eligibility');
SELECT extensions.ok(
  position('gateway=CASE WHEN v_remaining=0 THEN ''wallet'' ELSE ''cod'' END' IN pg_get_functiondef(
    'private.apply_customer_wallet_to_cod_order(uuid)'::regprocedure))>0,
  'fully wallet-paid orders are recorded as wallet payment, not a zero-value cash collection');
SELECT extensions.ok(
  position('balance_paise=balance_paise+NEW.wallet_applied_paise' IN pg_get_functiondef(
    'private.p6_4_restore_wallet_on_cancelled_order()'::regprocedure))>0,
  'cancelled wallet-paid orders credit the wallet back exactly once');

SELECT extensions.ok(
  position('gateway=''wallet'' AND method=''wallet''' IN pg_get_functiondef(
    'private.p6_4_restore_wallet_on_cancelled_order()'::regprocedure))>0
  AND position('amount_paise=NEW.wallet_applied_paise' IN pg_get_functiondef(
    'private.p6_4_restore_wallet_on_cancelled_order()'::regprocedure))>0,
  'cancelling a fully wallet-paid COD order reverses the matching captured wallet payment as well as restoring the wallet balance');

SELECT extensions.ok(
  position('subscription_package_cash_collections' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure))>0
  AND position('s.billing_model=''prepaid_package_cod''' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure))>0
  AND position('s.billing_model <> ''prepaid_package_cod''' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure))>0
  AND position('d.status IN (''scheduled'',''out_for_delivery'',''delivered'')' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure))>0,
  'scheduler preserves legacy COD generation and gates later prepaid days on verified full-package collection');

SELECT * FROM extensions.finish();
ROLLBACK;
