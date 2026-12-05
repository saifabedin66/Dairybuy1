-- P5: fail closed if a centrally supplied milk subscription carries legacy physical reservations.
-- Never consume or silently reconcile stale reservation movements during delivery completion.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_anchor text := '  FOR v_inv IN';
  v_guard text := E'  IF EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id=v_order.id)\n'
    || E'     AND NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id=v_order.id AND oi.milk_type IS NULL)\n'
    || E'     AND EXISTS (SELECT 1 FROM public.inventory_movements im WHERE im.reference_id=v_order.id::text\n'
    || E'       AND im.movement_type IN (''order_reservation'',''order_reservation_release'')) THEN\n'
    || E'    RAISE EXCEPTION ''Centrally supplied milk subscription must not have physical inventory reservations'' USING ERRCODE=''23514'';\n'
    || E'  END IF;\n';
  v_position integer;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.complete_subscription_delivery(uuid)'::pg_catalog.regprocedure
  ) INTO v_definition;

  v_position:=pg_catalog.strpos(v_definition,v_anchor);
  IF v_position=0 OR pg_catalog.strpos(pg_catalog.substr(v_definition,v_position+pg_catalog.length(v_anchor)),v_anchor)>0 THEN
    RAISE EXCEPTION 'P5 stale-reservation completion anchor was missing or ambiguous; migration aborted';
  END IF;

  IF pg_catalog.strpos(v_definition,'Centrally supplied milk subscription must not have physical inventory reservations')>0 THEN
    RAISE EXCEPTION 'P5 stale-reservation completion guard already exists; migration ordering is unexpected';
  END IF;

  v_definition:=pg_catalog.replace(v_definition,v_anchor,v_guard||v_anchor);
  IF pg_catalog.strpos(v_definition,'Centrally supplied milk subscription must not have physical inventory reservations')=0
     OR pg_catalog.strpos(v_definition,'Centrally supplied milk subscription must not have physical inventory reservations')>pg_catalog.strpos(v_definition,v_anchor) THEN
    RAISE EXCEPTION 'P5 stale-reservation completion guard was not installed before the inventory loop; migration aborted';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

COMMENT ON FUNCTION private.complete_subscription_delivery(uuid) IS
'Completes subscription delivery atomically. Centrally supplied milk orders must never carry physical reservation movements; stale legacy movements fail closed before inventory mutation. Physical non-milk reservations are consumed when present. Zero-reservation completion is allowed only for non-empty all-milk orders. COD collection remains separate.';

COMMIT;
