-- Batch 4 (D3): align first-order offer selection with claim release.
-- Redemption already ignores cancelled/failed orders and cancellation
-- releases the reserved claim, but selection rejected customers with ANY
-- order row, so a customer whose first order was cancelled could never
-- select the offer again. Exclude cancelled/failed orders from the
-- selection guard, mirroring the COD redemption guard exactly.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)'::pg_catalog.regprocedure
  ) INTO v_definition;

  v_old := $old$IF EXISTS (SELECT 1 FROM public.orders WHERE customer_id = v_customer) THEN$old$;
  v_new := $new$IF EXISTS (SELECT 1 FROM public.orders WHERE customer_id = v_customer AND status NOT IN ('cancelled', 'failed')) THEN$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Offer selection first-order guard anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

COMMIT;
