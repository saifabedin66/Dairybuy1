-- P6.4-A schema contract: package billing snapshots and wallet refund boundaries.
BEGIN;
SELECT extensions.plan(20);

SELECT extensions.ok(
  EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='subscriptions' AND column_name='billing_model'),
  'subscriptions have an explicit billing model for safe legacy coexistence'
);
SELECT extensions.is(
  (SELECT column_default FROM information_schema.columns
   WHERE table_schema='public' AND table_name='subscriptions' AND column_name='billing_model'),
  '''legacy_per_delivery''::text',
  'existing subscriptions default to the preserved legacy billing model'
);
SELECT extensions.ok(
  to_regclass('public.subscription_day_allocations') IS NOT NULL,
  'checkout-time daily allocation ledger exists'
);
SELECT extensions.ok(
  to_regclass('public.subscription_package_cash_collections') IS NOT NULL,
  'subscription-level full-package COD collection ledger exists'
);
SELECT extensions.ok(
  to_regclass('public.customer_wallet_accounts') IS NOT NULL
  AND to_regclass('public.customer_wallet_transactions') IS NOT NULL,
  'customer wallet account and append-only transaction ledger exist'
);
SELECT extensions.ok(
  to_regclass('public.subscription_refund_requests') IS NOT NULL
  AND to_regclass('public.subscription_refund_request_days') IS NOT NULL,
  'refund request and exact day-allocation reservation tables exist'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.subscription_day_allocations'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.subscription_package_cash_collections'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.customer_wallet_accounts'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.customer_wallet_transactions'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.subscription_refund_requests'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.subscription_refund_request_days'::regclass),
  'all new P6.4 public tables have RLS enabled'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.customer_wallet_transactions','INSERT')
  AND NOT has_table_privilege('authenticated','public.customer_wallet_transactions','UPDATE')
  AND NOT has_table_privilege('authenticated','public.customer_wallet_transactions','DELETE'),
  'customers cannot directly mutate wallet ledger rows'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.subscription_refund_requests','INSERT')
  AND NOT has_table_privilege('authenticated','public.subscription_refund_requests','UPDATE')
  AND NOT has_table_privilege('authenticated','public.subscription_refund_requests','DELETE'),
  'customers cannot directly mutate refund request decisions'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.subscription_day_allocations','INSERT')
  AND NOT has_table_privilege('authenticated','public.subscription_day_allocations','UPDATE')
  AND NOT has_table_privilege('authenticated','public.subscription_day_allocations','DELETE'),
  'customers cannot directly mutate per-day allocations'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.subscription_package_cash_collections','INSERT')
  AND NOT has_table_privilege('authenticated','public.subscription_package_cash_collections','UPDATE')
  AND NOT has_table_privilege('authenticated','public.subscription_package_cash_collections','DELETE'),
  'clients cannot directly alter subscription cash collection records'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.subscription_day_allocations'::regclass
      AND conname='chk_subscription_day_refund_not_over_allocated'),
  'daily refund amount is constrained to its original allocation'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.subscription_refund_requests'::regclass
      AND conname='chk_subscription_refund_request_amount'),
  'refund request amount cannot exceed its eligible amount'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.subscription_refund_requests'::regclass
      AND conname='chk_subscription_refund_decision'),
  'approved refund requires reviewer, timestamp and wallet transaction'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='uq_subscription_day_allocation'),
  'one immutable daily allocation exists per subscription delivery date'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND indexname='idx_subscription_refund_request_days_allocation'),
  'refund-day reservations are indexed for concurrency-safe eligibility checks'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.customer_wallet_transactions'::regclass
      AND conname='customer_wallet_transactions_source_type_check')
  AND EXISTS (SELECT 1 FROM pg_constraint
    WHERE conrelid='public.customer_wallet_transactions'::regclass
      AND conname='customer_wallet_transactions_direction_check'),
  'wallet ledger restricts sources to subscription refunds/order payments and has no withdrawal source'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.customer_wallet_accounts','SELECT')
  AND NOT has_table_privilege('anon','public.subscription_refund_requests','SELECT'),
  'anonymous users cannot read private wallet or refund records'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::pg_catalog.regprocedure
  ), 'v_discount:=8000')>0,
  '30-day subscription package receives one ₹80 discount (8,000 paise)'
);

SELECT extensions.ok(
  pg_catalog.pg_get_constraintdef(
    (SELECT oid FROM pg_catalog.pg_constraint
     WHERE conrelid='public.subscriptions'::regclass
       AND conname='chk_subscription_discount_policy')
  ) LIKE '%6000%' AND
  pg_catalog.pg_get_constraintdef(
    (SELECT oid FROM pg_catalog.pg_constraint
     WHERE conrelid='public.subscriptions'::regclass
       AND conname='chk_subscription_discount_policy')
  ) LIKE '%8000%' AND
  pg_catalog.pg_get_constraintdef(
    (SELECT oid FROM pg_catalog.pg_constraint
     WHERE conrelid='public.subscriptions'::regclass
       AND conname='chk_subscription_discount_policy')
  ) LIKE '%prepaid_package_cod%',
  'legacy 30-day discount remains supported while prepaid packages enforce the ₹80 discount'
);

SELECT * FROM extensions.finish();
ROLLBACK;
