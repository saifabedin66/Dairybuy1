-- Stage B compatibility contract tests plus the production COD-only launch guard.
-- The internal implementation retains its historical shape, but rejects prepaid at runtime.
BEGIN;
SELECT extensions.plan(16);

SELECT extensions.ok(
  to_regprocedure('public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)') IS NOT NULL,
  'seven-argument authenticated subscription checkout RPC remains available'
);
SELECT extensions.ok(
  to_regprocedure('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)') IS NOT NULL,
  'private transactional subscription checkout implementation remains available'
);
SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc WHERE oid=
    'public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)
  AND (SELECT prosecdef FROM pg_proc WHERE oid=
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure),
  'public wrapper is invoker-context and private implementation is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=
    'public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid=
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure),
  'both checkout functions pin an empty search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated',
    'public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE')
  AND NOT has_function_privilege('anon',
    'public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE')
  AND has_function_privilege('authenticated',
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE')
  AND NOT has_function_privilege('anon',
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE')
  AND NOT has_function_privilege('service_role',
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE'),
  'dual-mode checkout preserves authenticated-only invocation and private guard'
);

SELECT extensions.ok(
  position('p_payment_mode' IN pg_get_function_arguments(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0,
  'private checkout explicitly accepts a payment mode'
);
SELECT extensions.ok(
  position('p_payment_mode IS DISTINCT FROM ''cod''' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0,
  'private checkout rejects every payment mode except COD before creating records'
);
SELECT extensions.ok(
  position('p_payment_mode IS DISTINCT FROM ''cod''' IN pg_get_functiondef(
    'public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0
  AND NOT has_function_privilege('anon',
    'public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE'),
  'public API wrapper independently enforces COD-only and remains unavailable to anon'
);
SELECT extensions.ok(
  position('pending_payment' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0
  AND position('payment_verified_at' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0
  AND position('cod_activated_at' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0,
  'checkout distinguishes pending prepaid state from COD activation and online verification'
);
SELECT extensions.ok(
  position('payment_verified_at' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0
  AND position('cod_activated_at' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0,
  'implementation maintains separate prepaid and COD activation markers'
);
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.subscriptions'::regclass
      AND conname='chk_subscription_activation_payment_mode'
      AND convalidated
  ),
  'validated payment-mode activation constraint is installed'
);
SELECT extensions.ok(
  position('payment_verified_at IS NOT NULL' IN (
    SELECT pg_get_constraintdef(oid) FROM pg_constraint
    WHERE conrelid='public.subscriptions'::regclass
      AND conname='chk_subscription_activation_payment_mode'
  )) > 0
  AND position('cod_activated_at IS NOT NULL' IN (
    SELECT pg_get_constraintdef(oid) FROM pg_constraint
    WHERE conrelid='public.subscriptions'::regclass
      AND conname='chk_subscription_activation_payment_mode'
  )) > 0,
  'activation constraint models both mutually exclusive activation markers'
);
SELECT extensions.ok(
  position('payment_verified_at' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0
  AND position('cod_activated_at' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0,
  'delivery generator branches on the subscription payment mode'
);
SELECT extensions.ok(
  position('gateway_payment_id' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0
  AND position('captured' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0
  AND position('pending' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0,
  'delivery generator distinguishes verified prepaid orders from pending COD orders'
);
SELECT extensions.ok(
  position('FOR UPDATE OF s SKIP LOCKED' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0
  AND position('ON CONFLICT (subscription_id,delivery_date,delivery_slot_id) DO NOTHING' IN
    pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure)) > 0,
  'dual-mode generation preserves row locking and delivery idempotency'
);

SELECT extensions.ok(
  position('p_expected_total_paise' IN pg_get_function_arguments(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0
  AND position('v_quote->>''total_paise''' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  )) > 0,
  'checkout atomically rejects a changed database quote before creating a subscription'
);

SELECT * FROM extensions.finish();
ROLLBACK;
