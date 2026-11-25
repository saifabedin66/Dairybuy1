-- Fix the final JSON recordset projection in sync_active_cart so delivery_fee_paise
-- is available to the INSERT SELECT as well as the validation recordsets.
DO $migration$
DECLARE
  v_definition text;
  v_old text := '    unit_price_paise integer,' || pg_catalog.chr(10) || '    quantity_litres numeric';
BEGIN
  v_definition := pg_catalog.pg_get_functiondef('public.sync_active_cart(jsonb)'::regprocedure);
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'sync_active_cart insert recordset already changed; manual reconciliation required';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old,
    '    unit_price_paise integer,' || pg_catalog.chr(10) ||
    '    delivery_fee_paise integer,' || pg_catalog.chr(10) ||
    '    quantity_litres numeric');
  EXECUTE v_definition;
END;
$migration$;
