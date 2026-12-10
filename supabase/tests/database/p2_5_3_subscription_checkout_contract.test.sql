-- P2.5.3: subscription quote and checkout security/validation regression contract.
BEGIN;
SELECT extensions.plan(17);

DO $debug$
DECLARE
  v_quote record;
  v_private record;
BEGIN
  SELECT prosecdef,proconfig,proacl INTO v_quote
  FROM pg_proc
  WHERE oid='public.quote_subscription(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure;
  RAISE NOTICE 'P2.5.3 quote wrapper secdef=%, config=%, acl=%',
    v_quote.prosecdef,v_quote.proconfig,v_quote.proacl;

  SELECT prosecdef,proconfig,proacl INTO v_private
  FROM pg_proc
  WHERE oid='private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure;
  RAISE NOTICE 'P2.5.3 private quote secdef=%, config=%, acl=%',
    v_private.prosecdef,v_private.proconfig,v_private.proacl;
  RAISE NOTICE 'P2.5.3 private quote execute privileges auth=%, anon=%, service_role=%',
    has_function_privilege('authenticated','private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE'),
    has_function_privilege('anon','private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE'),
    has_function_privilege('service_role','private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE');
END;
$debug$;

SELECT extensions.ok(
  to_regprocedure('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)') IS NOT NULL
  AND to_regprocedure('public.quote_subscription(uuid,uuid,date,public.subscription_plan_enum,jsonb)') IS NOT NULL,
  'private quote implementation and authenticated public wrapper exist'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.quote_subscription(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.quote_subscription(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure),
  'public quote wrapper is SECURITY DEFINER with an empty search_path'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.quote_subscription(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE')
  AND NOT has_function_privilege('anon','public.quote_subscription(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.quote_subscription(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE'),
  'only authenticated customers can invoke the public quote wrapper'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure)
  AND NOT has_function_privilege('authenticated','private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE')
  AND NOT has_function_privilege('anon','private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE')
  AND NOT has_function_privilege('service_role','private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)','EXECUTE'),
  'private quote implementation is SECURITY DEFINER, pins search_path and is not directly executable by API roles'
);

SELECT extensions.ok(
  position('a.customer_id=v_customer' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('sa.is_active' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('sp.is_active' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0,
  'quote is restricted to the authenticated customer address and currently active service-area mapping'
);

SELECT extensions.ok(
  position('p_start_date < v_local::date + 1' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('WHERE ds.id=p_delivery_slot_id AND ds.is_active' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0,
  'quote requires a future start date and an active delivery slot'
);

SELECT extensions.ok(
  position('pv.is_orderable AND p.is_active' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('v.is_approved AND v.ordering_enabled' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('vp.is_current' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0,
  'quote validates active orderable milk, approved ordering vendors and current vendor pricing'
);

SELECT extensions.ok(
  position('30_day' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('6000' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0,
  '30-day subscription retains the owner-approved 6000-paise package discount'
);

SELECT extensions.ok(
  position('v_delivery_fee:=v_delivery_fee*v_days' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('v_total:=v_subtotal+v_delivery_fee-v_discount' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0,
  'quote multiplies the once-per-delivery basket fee by plan duration and computes the final total consistently'
);

SELECT extensions.ok(
  position('delivery_fee_paise' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0
  AND position('delivery_fee_per_delivery_paise' IN pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ))>0,
  'quote exposes basket delivery fee and each line delivery-fee snapshot'
);

SELECT extensions.ok(
  to_regprocedure('private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)') IS NOT NULL
  AND to_regprocedure('public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)') IS NOT NULL
  AND NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure),
  'checkout retains an invoker-context public wrapper with an empty search_path'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure),
  'private checkout implementation is SECURITY DEFINER with an empty search_path'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE')
  AND NOT has_function_privilege('anon','public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)','EXECUTE'),
  'only authenticated customers can invoke the public checkout wrapper'
);

SELECT extensions.ok(
  position('p_payment_mode IS DISTINCT FROM ''cod''' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0
  AND position('p_payment_mode IS DISTINCT FROM ''cod''' IN pg_get_functiondef(
    'public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0,
  'private implementation and public wrapper independently enforce COD-only checkout'
);

SELECT extensions.ok(
  position('pg_advisory_xact_lock' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0
  AND position('p_expected_total_paise' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0
  AND position('v_quote->>''total_paise''' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0,
  'checkout serializes idempotent requests and rejects a stale expected quote before creating records'
);

SELECT extensions.ok(
  position('cod_activated_at' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0
  AND position('''pending''' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0
  AND position('subscription.cod.activated' IN pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ))>0,
  'COD checkout activates the subscription agreement without fabricating a captured payment'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname='public' AND tablename='subscriptions'
      AND indexname='uq_subscriptions_customer_idempotency'
  ),
  'customer-scoped subscription idempotency uniqueness remains installed'
);

SELECT * FROM extensions.finish();
ROLLBACK;
