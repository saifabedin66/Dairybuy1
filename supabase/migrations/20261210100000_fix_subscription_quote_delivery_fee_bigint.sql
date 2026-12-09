-- Normalize subscription quote delivery-fee comparison to bigint.
-- The source function uses SQL GREATEST unqualified because search_path is empty.
BEGIN;
DO $migration$
DECLARE
  v_def text;
  v_old text := 'v_delivery_fee:=greatest(v_delivery_fee,v_line_fee)';
  v_new text := 'v_delivery_fee:=CASE WHEN v_delivery_fee>=v_line_fee::bigint THEN v_delivery_fee ELSE v_line_fee::bigint END';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ) INTO v_def;
  IF pg_catalog.strpos(v_def,v_new)>0 THEN RETURN; END IF;
  IF pg_catalog.strpos(v_def,v_old)=0 THEN
    RAISE EXCEPTION 'Subscription quote delivery-fee comparison anchor not found; refusing unexpected rewrite';
  END IF;
  EXECUTE pg_catalog.replace(v_def,v_old,v_new);
END;
$migration$;
COMMIT;
