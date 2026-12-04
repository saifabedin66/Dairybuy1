-- P3.3 CI repair: make private COD RPC RETURN QUERY expressions match
-- their declared text output columns exactly. Preserve function bodies,
-- security attributes, ownership and ACLs; only cast the status expressions.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_signature regprocedure;
  v_before text;
  v_after text;
BEGIN
  v_signature := 'private.review_cod_cash_collection(uuid,text,text)'::regprocedure;
  v_definition := pg_catalog.pg_get_functiondef(v_signature);
  v_before := v_definition;
  v_definition := pg_catalog.replace(
    v_definition,
    'v_collection.status, v_payment.status, true;',
    'v_collection.status::text, v_payment.status, true;'
  );
  IF v_definition = v_before
     OR pg_catalog.strpos(v_definition, 'v_collection.status::text, v_payment.status, true;') = 0 THEN
    RAISE EXCEPTION 'P3.3 repair anchor mismatch: review_cod_cash_collection replay status';
  END IF;
  EXECUTE v_definition;

  v_signature := 'private.resolve_cod_collection_discrepancy(uuid,integer,text,text)'::regprocedure;
  v_definition := pg_catalog.pg_get_functiondef(v_signature);
  v_before := v_definition;
  v_definition := pg_catalog.replace(
    v_definition,
    'v_collection.id,p_order_id,v_collection.status,v_payment.status,true;',
    'v_collection.id,p_order_id,v_collection.status::text,v_payment.status,true;'
  );
  IF v_definition = v_before
     OR pg_catalog.strpos(v_definition, 'v_collection.status::text,v_payment.status,true;') = 0 THEN
    RAISE EXCEPTION 'P3.3 repair anchor mismatch: resolve_cod_collection_discrepancy replay status';
  END IF;
  EXECUTE v_definition;

  v_signature := 'private.get_admin_cod_financial_report(date,date,uuid,uuid)'::regprocedure;
  v_definition := pg_catalog.pg_get_functiondef(v_signature);
  v_before := v_definition;
  v_definition := pg_catalog.replace(
    v_definition,
    'COALESCE(c.status, ''not_recorded'')',
    'COALESCE(c.status, ''not_recorded'')::text'
  );
  IF v_definition = v_before
     OR pg_catalog.strpos(v_definition, 'COALESCE(c.status, ''not_recorded'')::text') = 0 THEN
    RAISE EXCEPTION 'P3.3 repair anchor mismatch: get_admin_cod_financial_report status';
  END IF;
  EXECUTE v_definition;
END;
$migration$;

COMMIT;
