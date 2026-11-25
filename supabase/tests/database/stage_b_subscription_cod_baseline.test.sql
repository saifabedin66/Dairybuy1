-- Stage B baseline: preserve the existing authenticated subscription-COD path.
-- These assertions protect the six-argument COD compatibility adapter after the
-- forward dual-mode migration. The shared private implementation owns the COD logic.
BEGIN;
SELECT extensions.plan(16);

SELECT extensions.ok(
  to_regprocedure('public.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)') IS NOT NULL,
  'legacy six-argument subscription checkout RPC remains available'
);
SELECT extensions.ok(
  to_regprocedure('private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)') IS NOT NULL,
  'legacy private checkout implementation remains available'
);
SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc
   WHERE oid='public.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)
  AND NOT (SELECT prosecdef FROM pg_proc
   WHERE oid='private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)
  AND (SELECT prosecdef FROM pg_proc
   WHERE oid='private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure),
  'legacy wrappers remain invoker-context and shared private implementation is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='public.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure),
  'legacy wrappers and shared checkout implementation pin an empty search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)','EXECUTE')
  AND has_function_privilege('authenticated','private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)','EXECUTE')
  AND NOT has_function_privilege('service_role','private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)','EXECUTE'),
  'legacy checkout preserves the authenticated private-function guard and denies anon/service-role execution'
);

SELECT extensions.ok(
  position('cod' IN pg_get_functiondef('private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)) > 0
  AND position('''cod''' IN pg_get_functiondef('private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)) > 0
  AND position('cod_activated_at' IN pg_get_functiondef('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)) > 0
  AND position('pg_catalog.now()' IN pg_get_functiondef('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)) > 0,
  'legacy COD checkout records its server-generated COD activation marker'
);
SELECT extensions.ok(
  position('payment_verified_at' IN pg_get_functiondef(
    'private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure
  )) = 0,
  'legacy COD checkout does not claim online payment verification'
);
SELECT extensions.ok(
  position('''cod''' IN pg_get_functiondef('private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)) > 0
  AND position('''active''' IN pg_get_functiondef('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)) > 0
  AND position('p_payment_mode=''cod''' IN pg_get_functiondef('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)) > 0
  AND position('''pending''' IN pg_get_functiondef('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)) > 0,
  'legacy checkout activates COD subscriptions and creates a pending COD plan agreement'
);
SELECT extensions.ok(
  position('''cod''' IN pg_get_functiondef('private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure)) > 0
  AND position('subscription.cod.activated' IN pg_get_functiondef('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)) > 0,
  'legacy COD activation writes its dedicated audit event'
);

SELECT extensions.ok(
  to_regprocedure('private.generate_subscription_deliveries(date)') IS NOT NULL
  AND to_regprocedure('public.generate_subscription_deliveries(date)') IS NOT NULL,
  'subscription delivery generator and service-role wrapper remain available'
);
SELECT extensions.ok(
  has_function_privilege('service_role','public.generate_subscription_deliveries(date)','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.generate_subscription_deliveries(date)','EXECUTE')
  AND NOT has_function_privilege('anon','public.generate_subscription_deliveries(date)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.generate_subscription_deliveries(date)','EXECUTE'),
  'delivery generation remains service-role-only'
);
SELECT extensions.ok(
  position('''cod'',''pending'',''cod''' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0
  AND position('INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)' IN
    pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure)) > 0,
  'legacy COD generator creates a separate pending COD payment for each delivery order'
);
SELECT extensions.ok(
  position('FOR UPDATE OF s SKIP LOCKED' IN pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  )) > 0
  AND position('ON CONFLICT (subscription_id,delivery_date,delivery_slot_id) DO NOTHING' IN
    pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure)) > 0,
  'delivery generation retains row locking and duplicate-delivery protection'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.subscriptions'::regclass
      AND conname='chk_subscription_activation_payment_mode'
      AND convalidated
  ),
  'validated mutually exclusive payment-mode activation guard is installed'
);
SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.orders'::regclass
      AND conname='chk_order_subscription_link'
      AND pg_get_constraintdef(oid) ILIKE '%payment_method%'
      AND pg_get_constraintdef(oid) ILIKE '%cod%'
      AND pg_get_constraintdef(oid) ILIKE '%captured%'
  ),
  'subscription order constraint preserves current online and COD settlement states'
);

SELECT extensions.ok(
  position('v_expected_total_paise' IN pg_get_functiondef(
    'private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure
  )) > 0
  AND position('p.amount_paise' IN pg_get_functiondef(
    'private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)'::regprocedure
  )) > 0,
  'legacy COD idempotent replay uses the persisted amount instead of requiring a fresh quote'
);

SELECT * FROM extensions.finish();
ROLLBACK;
