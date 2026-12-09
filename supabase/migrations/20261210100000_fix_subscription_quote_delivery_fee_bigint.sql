-- Fix subscription quote delivery fee using the SQL GREATEST expression.
-- GREATEST is SQL syntax, not a schema-qualified pg_catalog function.
BEGIN;
DO $migration$
DECLARE
  v_def text;
  v_bad text := 'pg_catalog.greatest(v_delivery_fee,v_line_fee::bigint)';
  v_new text := 'greatest(v_delivery_fee,v_line_fee::bigint)';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ) INTO v_def;
  IF pg_catalog.strpos(v_def,v_new)>0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_def,v_bad)=0 THEN
    RAISE EXCEPTION 'Subscription quote GREATEST correction anchor not found; refusing unexpected rewrite';
  END IF;
  v_def := pg_catalog.replace(v_def,v_bad,v_new);
  EXECUTE v_def;
END;
$migration$;
COMMIT;
