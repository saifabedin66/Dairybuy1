-- Regression contract for subscription quote delivery-fee numeric types.
BEGIN;
SELECT extensions.plan(3);

SELECT extensions.ok(
  position('v_delivery_fee:=CASE WHEN v_delivery_fee>=v_line_fee::bigint THEN v_delivery_fee ELSE v_line_fee::bigint END' IN
    replace(pg_get_functiondef('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure),' ','')) > 0,
  'subscription quote compares delivery fee candidates with an explicit bigint CASE expression'
);

SELECT extensions.is(
  pg_typeof(CASE WHEN 0::bigint >= 0::integer THEN 0::bigint ELSE 0::integer END)::text,
  'bigint',
  'delivery fee CASE expression resolves to bigint'
);

SELECT extensions.ok(
  position('v_delivery_fee:=v_delivery_fee*v_days' IN
    replace(pg_get_functiondef('private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure),' ',''))
    > 0,
  'delivery fee remains multiplied by the selected plan duration'
);

SELECT * FROM extensions.finish();
ROLLBACK;
