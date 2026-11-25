-- Keep the authenticated cart snapshot contract aligned with FREE delivery.
-- Catalogue rows store the final customer price as unit price and zero fee.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  v_definition := pg_catalog.pg_get_functiondef(
    'private.validate_cart_item_snapshot()'::pg_catalog.regprocedure
  );

  v_old := 'OR NEW.unit_price_paise IS DISTINCT FROM v_purchase_price ' ||
           'OR NEW.delivery_fee_paise IS DISTINCT FROM v_delivery_component THEN';
  v_new := 'OR NEW.unit_price_paise IS DISTINCT FROM v_final_price ' ||
           'OR NEW.delivery_fee_paise IS DISTINCT FROM 0 THEN';

  IF pg_catalog.strpos(v_definition, v_old) > 0 THEN
    v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  ELSIF pg_catalog.strpos(v_definition, v_new) = 0 THEN
    RAISE EXCEPTION 'Cart final-price/free-delivery validation anchor missing; manual reconciliation required';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

COMMIT;
