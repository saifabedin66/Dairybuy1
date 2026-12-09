-- Regression contract for subscription quote delivery-fee numeric types.
BEGIN;
SELECT extensions.plan(3);

SELECT extensions.ok(
  position('greatest(v_delivery_fee,v_line_fee::bigint)' IN
    replace(pg_get_functiondef('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure),' ','')) > 0,
  'subscription quote uses unqualified SQL GREATEST with bigint delivery fee operands'
);

SELECT extensions.is(
  pg_typeof(greatest(0::bigint, 0::bigint))::text,
  'bigint',
  'GREATEST resolves to bigint for the quote accumulator and candidate'
);

SELECT extensions.ok(
  position('v_delivery_fee:=v_delivery_fee*v_days' IN
    replace(pg_get_functiondef('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure),' ',''))
    > 0,
  'delivery fee remains multiplied by the selected plan duration'
);

SELECT * FROM extensions.finish();
ROLLBACK;
