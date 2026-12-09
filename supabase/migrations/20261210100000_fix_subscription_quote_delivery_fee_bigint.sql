-- Fix bigint/integer overload resolution in authoritative subscription quote.
-- Keep delivery-fee selection and pricing unchanged; normalize the candidate type.
BEGIN;

DO $migration$
DECLARE
  v_def text;
  v_old text := 'pg_catalog.greatest(v_delivery_fee,v_line_fee)';
  v_new text := 'pg_catalog.greatest(v_delivery_fee,v_line_fee::bigint)';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ) INTO v_def;

  IF pg_catalog.strpos(v_def,v_new)>0 THEN
    -- Idempotent guard for environments where the corrected definition is already present.
    RETURN;
  END IF;

  IF pg_catalog.strpos(v_def,v_old)=0 THEN
    RAISE EXCEPTION 'Subscription quote delivery-fee type-fix anchor not found; refusing to rewrite an unexpected function';
  END IF;

  v_def := pg_catalog.replace(v_def,v_old,v_new);
  EXECUTE v_def;
END;
$migration$;

COMMIT;
