-- Fix Supabase safe-update rejection in the authoritative COD checkout RPC.
-- Preserve the intentional full-table rewrite of this transaction-local temp table,
-- while making the unfiltered update explicit and auditable.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_unsafe text := 'UPDATE pg_temp.dby_checkout_lines SET delivery_fee=0,line_total=(unit_price::bigint*quantity)::integer;';
  v_safe text := 'UPDATE pg_temp.dby_checkout_lines SET delivery_fee=0,line_total=(unit_price::bigint*quantity)::integer WHERE true;';
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  );

  IF pg_catalog.strpos(v_definition, v_unsafe) > 0 THEN
    EXECUTE pg_catalog.replace(v_definition, v_unsafe, v_safe);
  ELSIF pg_catalog.strpos(v_definition, v_safe) = 0
    AND pg_catalog.strpos(v_definition, 'pg_temp.dby_checkout_lines') > 0 THEN
    RAISE EXCEPTION 'COD checkout temp-table update pattern changed; refusing an unverified function rewrite';
  END IF;
END;
$migration$;

COMMIT;
