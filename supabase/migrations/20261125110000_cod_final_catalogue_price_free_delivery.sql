-- Preserve final catalogue customer prices while keeping delivery free.
-- The cart snapshot still stores the validated base and component separately;
-- COD checkout snapshots the complete final price as the line unit price.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  );

  v_old := '      v_price:=v_variant.purchase_price_paise;' || pg_catalog.chr(10) ||
           '      v_fee:=v_variant.sheet_delivery_component_paise;';
  v_new := '      v_price:=v_variant.final_price_paise;' || pg_catalog.chr(10) ||
           '      v_fee:=0;';

  IF pg_catalog.strpos(v_definition, v_old) > 0 THEN
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  ELSIF pg_catalog.strpos(v_definition, v_new) = 0 THEN
    RAISE EXCEPTION 'COD final-price/free-delivery anchor missing; manual reconciliation required';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

COMMIT;
