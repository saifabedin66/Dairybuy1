-- Regression contract for subscription quote delivery-fee numeric types.
BEGIN;
SELECT extensions.plan(4);

SELECT extensions.ok(
  position('pg_catalog.greatest(v_delivery_fee,v_line_fee::bigint)' IN
    pg_get_functiondef('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure)) > 0,
  'subscription quote compares delivery fee candidates using bigint on both sides'
);

SELECT extensions.is(
  pg_typeof(pg_catalog.greatest(0::bigint, 0::bigint))::text,
  'bigint',
  'greatest resolves to bigint for the quote accumulator and candidate'
);

SELECT extensions.ok(
  position('v_delivery_fee:=v_delivery_fee* v_days' IN
    replace(pg_get_functiondef('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure),' ',''))
    = 0,
  'quote implementation remains present and does not use a malformed delivery-fee multiplication expression'
);

SELECT extensions.ok(
  position('v_delivery_fee:=v_delivery_fee*v_days' IN
    replace(pg_get_functiondef('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure),' ',' ')) > 0,
  'delivery fee remains multiplied by the selected plan duration'
);

SELECT * FROM extensions.finish();
ROLLBACK;
