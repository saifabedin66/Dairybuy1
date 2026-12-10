-- P4.7: one-time COD orders containing centrally supplied milk do not
-- reserve physical inventory. Keep reservation checks for every non-milk line.
BEGIN;

DO $migration$
DECLARE
  v_cancel_definition text;
  v_cancel_anchor text := $cancel_anchor$
  IF NOT EXISTS (SELECT 1 FROM public.inventory_movements im
    WHERE im.reference_id=p_order_id::text AND im.movement_type='order_reservation') THEN
    RAISE EXCEPTION 'Order inventory reservation is missing; cancellation was not applied' USING ERRCODE = '23514';
  END IF;
$cancel_anchor$;
  v_cancel_replacement text := $cancel_replacement$
  IF NOT EXISTS (
    SELECT 1 FROM public.order_items oi WHERE oi.order_id = p_order_id
  ) OR (
    EXISTS (
      SELECT 1 FROM public.order_items oi
      WHERE oi.order_id = p_order_id AND oi.milk_type IS NULL
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.inventory_movements im
      WHERE im.reference_id = p_order_id::text
        AND im.movement_type = 'order_reservation'
    )
  ) THEN
    RAISE EXCEPTION 'Order inventory reservation is missing; cancellation was not applied' USING ERRCODE = '23514';
  END IF;
$cancel_replacement$;
  v_cancel_loop_anchor text := '  FOR v_inventory IN';
  v_cancel_guard text := $cancel_guard$
  IF EXISTS (
    SELECT 1
    FROM public.order_items oi
    JOIN public.inventory i
      ON i.product_variant_id = oi.product_variant_id
     AND i.service_area_id = v_order.service_area_id
    JOIN public.inventory_movements im ON im.inventory_id = i.id
    WHERE oi.order_id = p_order_id
      AND oi.milk_type IS NOT NULL
      AND im.reference_id = p_order_id::text
      AND im.movement_type IN ('order_reservation', 'order_reservation_release')
  ) THEN
    RAISE EXCEPTION 'Centrally supplied milk order lines must not have physical inventory reservations'
      USING ERRCODE = '23514';
  END IF;

$cancel_guard$;

  v_transition_definition text;
  v_transition_loop_anchor text := '    FOR v_inventory IN';
  v_transition_guard text := $transition_guard$
    IF EXISTS (
      SELECT 1
      FROM public.order_items oi
      JOIN public.inventory i
        ON i.product_variant_id = oi.product_variant_id
       AND i.service_area_id = v_order.service_area_id
      JOIN public.inventory_movements im ON im.inventory_id = i.id
      WHERE oi.order_id = p_order_id
        AND oi.milk_type IS NOT NULL
        AND im.reference_id = p_order_id::text
        AND im.movement_type IN ('order_reservation', 'order_reservation_release')
    ) THEN
      RAISE EXCEPTION 'Centrally supplied milk order lines must not have physical inventory reservations'
        USING ERRCODE = '23514';
    END IF;

$transition_guard$;
  v_transition_anchor text := '    IF v_settled_rows = 0 THEN';
  v_transition_replacement text := $transition_replacement$
    IF v_settled_rows = 0 AND (
      NOT EXISTS (
        SELECT 1 FROM public.order_items oi WHERE oi.order_id = p_order_id
      )
      OR EXISTS (
        SELECT 1 FROM public.order_items oi
        WHERE oi.order_id = p_order_id AND oi.milk_type IS NULL
      )
    ) THEN
$transition_replacement$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.cancel_customer_cod_order(uuid)'::pg_catalog.regprocedure
  ) INTO v_cancel_definition;

  IF pg_catalog.strpos(v_cancel_definition, v_cancel_anchor) = 0
     OR pg_catalog.strpos(
       pg_catalog.substr(v_cancel_definition,
         pg_catalog.strpos(v_cancel_definition, v_cancel_anchor) + pg_catalog.length(v_cancel_anchor)),
       v_cancel_anchor
     ) > 0 THEN
    RAISE EXCEPTION 'P4.7 customer cancellation anchor missing or ambiguous; migration aborted';
  END IF;

  IF pg_catalog.strpos(v_cancel_definition, v_cancel_loop_anchor) = 0
     OR pg_catalog.strpos(
       pg_catalog.substr(v_cancel_definition,
         pg_catalog.strpos(v_cancel_definition, v_cancel_loop_anchor) + pg_catalog.length(v_cancel_loop_anchor)),
       v_cancel_loop_anchor
     ) > 0 THEN
    RAISE EXCEPTION 'P4.7 customer cancellation inventory loop anchor missing or ambiguous; migration aborted';
  END IF;

  v_cancel_definition := pg_catalog.replace(v_cancel_definition, v_cancel_anchor, v_cancel_replacement);
  v_cancel_definition := pg_catalog.replace(v_cancel_definition, v_cancel_loop_anchor,
    v_cancel_guard || v_cancel_loop_anchor);

  IF pg_catalog.strpos(v_cancel_definition, 'oi.milk_type IS NULL') = 0
     OR pg_catalog.strpos(v_cancel_definition, 'Centrally supplied milk order lines must not have physical inventory reservations') = 0 THEN
    RAISE EXCEPTION 'P4.7 customer cancellation guards were not installed; migration aborted';
  END IF;

  EXECUTE v_cancel_definition;

  SELECT pg_catalog.pg_get_functiondef(
    'private.transition_one_time_cod_order(uuid,public.order_status_enum,text)'::pg_catalog.regprocedure
  ) INTO v_transition_definition;

  IF pg_catalog.strpos(v_transition_definition, v_transition_anchor) = 0
     OR pg_catalog.strpos(
       pg_catalog.substr(v_transition_definition,
         pg_catalog.strpos(v_transition_definition, v_transition_anchor) + pg_catalog.length(v_transition_anchor)),
       v_transition_anchor
     ) > 0 THEN
    RAISE EXCEPTION 'P4.7 order delivery reservation anchor missing or ambiguous; migration aborted';
  END IF;

  IF pg_catalog.strpos(v_transition_definition, v_transition_loop_anchor) = 0
     OR pg_catalog.strpos(
       pg_catalog.substr(v_transition_definition,
         pg_catalog.strpos(v_transition_definition, v_transition_loop_anchor) + pg_catalog.length(v_transition_loop_anchor)),
       v_transition_loop_anchor
     ) > 0 THEN
    RAISE EXCEPTION 'P4.7 order delivery inventory loop anchor missing or ambiguous; migration aborted';
  END IF;

  v_transition_definition := pg_catalog.replace(v_transition_definition, v_transition_anchor, v_transition_replacement);
  v_transition_definition := pg_catalog.replace(v_transition_definition, v_transition_loop_anchor,
    v_transition_guard || v_transition_loop_anchor);

  IF pg_catalog.strpos(v_transition_definition, 'oi.milk_type IS NULL') = 0
     OR pg_catalog.strpos(v_transition_definition, 'Centrally supplied milk order lines must not have physical inventory reservations') = 0
     OR pg_catalog.strpos(v_transition_definition, 'v_settled_rows = 0 AND (') = 0 THEN
    RAISE EXCEPTION 'P4.7 order delivery guards were not installed; migration aborted';
  END IF;

  EXECUTE v_transition_definition;
END;
$migration$;

COMMENT ON FUNCTION private.cancel_customer_cod_order(uuid) IS
'Atomically cancels an owned pending one-time COD order before its delivery-slot cutoff. Centrally supplied milk lines need no physical reservation; non-milk lines still require reservation evidence. Legacy physical reservations on milk lines fail closed.';

COMMENT ON FUNCTION private.transition_one_time_cod_order(uuid,public.order_status_enum,text) IS
'Atomically transitions one-time COD orders. Centrally supplied milk lines need no physical reservation at delivery; non-milk lines still require reservation settlement. Legacy physical reservations on milk lines fail closed.';

COMMIT;
