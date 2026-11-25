-- Phase 4.4.8: safely reconcile initial history for proven one-time COD orders.
-- The earlier Phase 4.4.7 backfill was intentionally broad. This corrective
-- migration removes only its identifiable synthetic events when the source
-- order cannot be proven to have completed the transactional checkout flow,
-- then inserts missing initial events for orders with complete checkout evidence.

BEGIN;

-- Normalize the earlier synthetic note for any order that satisfies the
-- strict checkout-evidence predicate. Keep its original event timestamp.
UPDATE public.order_status_history AS h
SET note = 'Order placed'
FROM public.orders AS o
WHERE h.order_id = o.id
  AND h.from_status IS NULL
  AND h.to_status = 'pending_confirmation'
  AND h.changed_by = o.customer_id
  AND h.note = 'Order placed (history backfill)'
  AND o.order_type = 'one_time'
  AND o.payment_method = 'cod'
  AND o.status IN (
    'pending_confirmation', 'confirmed', 'processing',
    'out_for_delivery', 'delivered', 'cancelled'
  )
  AND o.idempotency_key IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = o.id)
  AND EXISTS (
    SELECT 1 FROM public.payments p
    WHERE p.order_id = o.id AND p.gateway = 'cod' AND p.method = 'cod'
      AND p.status = o.payment_status
      AND p.status IN ('pending', 'captured')
      AND p.amount_paise = o.total_paise
      AND (
        p.status = 'pending'
        OR EXISTS (
          SELECT 1
          FROM public.cod_collections AS cc
          WHERE cc.order_id = o.id
            AND cc.status = 'verified'
            AND cc.amount_collected_paise = o.total_paise
            AND cc.verified_by_manager_id IS NOT NULL
            AND cc.verified_at IS NOT NULL
        )
      ))
  AND EXISTS (
    SELECT 1 FROM public.inventory_movements im
    WHERE im.reference_id = o.id::text AND im.movement_type = 'order_reservation'
  );

CREATE OR REPLACE FUNCTION private.backfill_initial_one_time_cod_order_history()
RETURNS integer
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_normalized integer := 0;
  v_deleted integer := 0;
  v_inserted integer := 0;
BEGIN
  -- Keep the function itself fully idempotent: normalize old synthetic
  -- customer-facing events even when this function is invoked after migration.
  UPDATE public.order_status_history AS h
  SET note = 'Order placed'
  FROM public.orders AS o
  WHERE h.order_id = o.id
    AND h.from_status IS NULL
    AND h.to_status = 'pending_confirmation'
    AND h.changed_by = o.customer_id
    AND h.note = 'Order placed (history backfill)'
    AND o.order_type = 'one_time'
    AND o.payment_method = 'cod'
    AND o.status IN (
      'pending_confirmation', 'confirmed', 'processing',
      'out_for_delivery', 'delivered', 'cancelled'
    )
    AND o.idempotency_key IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id = o.id)
    AND EXISTS (
      SELECT 1 FROM public.payments p
      WHERE p.order_id = o.id AND p.gateway = 'cod' AND p.method = 'cod'
        AND p.status = o.payment_status
        AND p.status IN ('pending', 'captured')
        AND p.amount_paise = o.total_paise
        AND (
          p.status = 'pending'
          OR EXISTS (
            SELECT 1
            FROM public.cod_collections AS cc
            WHERE cc.order_id = o.id
              AND cc.status = 'verified'
              AND cc.amount_collected_paise = o.total_paise
              AND cc.verified_by_manager_id IS NOT NULL
              AND cc.verified_at IS NOT NULL
          )
        ))
    AND EXISTS (
      SELECT 1 FROM public.inventory_movements im
      WHERE im.reference_id = o.id::text AND im.movement_type = 'order_reservation'
    );
  GET DIAGNOSTICS v_normalized = ROW_COUNT;

  -- Remove only rows created by the earlier broad backfill, and only when the
  -- order lacks the evidence written atomically by private.create_cod_order.
  DELETE FROM public.order_status_history AS h
  USING public.orders AS o
  WHERE h.order_id = o.id
    AND h.from_status IS NULL
    AND h.to_status = 'pending_confirmation'
    AND h.changed_by = o.customer_id
    AND h.note = 'Order placed (history backfill)'
    AND NOT (
      o.order_type = 'one_time'
      AND o.payment_method = 'cod'
      AND o.status IN (
        'pending_confirmation', 'confirmed', 'processing',
        'out_for_delivery', 'delivered', 'cancelled'
      )
      AND o.idempotency_key IS NOT NULL
      AND EXISTS (
        SELECT 1
        FROM public.order_items AS oi
        WHERE oi.order_id = o.id
      )
      AND EXISTS (
        SELECT 1
        FROM public.payments AS p
        WHERE p.order_id = o.id
          AND p.gateway = 'cod'
          AND p.method = 'cod'
          AND p.status = o.payment_status
          AND p.status IN ('pending', 'captured')
          AND p.amount_paise = o.total_paise
          AND (
            p.status = 'pending'
            OR EXISTS (
              SELECT 1
              FROM public.cod_collections AS cc
              WHERE cc.order_id = o.id
                AND cc.status = 'verified'
                AND cc.amount_collected_paise = o.total_paise
                AND cc.verified_by_manager_id IS NOT NULL
                AND cc.verified_at IS NOT NULL
            )
          )
      )
      AND EXISTS (
        SELECT 1
        FROM public.inventory_movements AS im
        WHERE im.reference_id = o.id::text
          AND im.movement_type = 'order_reservation'
      )
    );
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  -- An idempotency key is the authoritative marker that this row came through
  -- the transactional checkout RPC. Require corroborating order-item,
  -- payment and inventory-reservation records before exposing it in history.
  INSERT INTO public.order_status_history (
    order_id, from_status, to_status, changed_by, note, created_at
  )
  SELECT
    o.id, NULL, 'pending_confirmation', o.customer_id, 'Order placed', o.created_at
  FROM public.orders AS o
  WHERE o.order_type = 'one_time'
    AND o.payment_method = 'cod'
    AND o.status IN (
      'pending_confirmation', 'confirmed', 'processing',
      'out_for_delivery', 'delivered', 'cancelled'
    )
    AND o.idempotency_key IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.order_items AS oi
      WHERE oi.order_id = o.id
    )
    AND EXISTS (
      SELECT 1
      FROM public.payments AS p
      WHERE p.order_id = o.id
        AND p.gateway = 'cod'
        AND p.method = 'cod'
        AND p.status = o.payment_status
        AND p.status IN ('pending', 'captured')
        AND p.amount_paise = o.total_paise
        AND (
          p.status = 'pending'
          OR EXISTS (
            SELECT 1
            FROM public.cod_collections AS cc
            WHERE cc.order_id = o.id
              AND cc.status = 'verified'
              AND cc.amount_collected_paise = o.total_paise
              AND cc.verified_by_manager_id IS NOT NULL
              AND cc.verified_at IS NOT NULL
          )
        )
    )
    AND EXISTS (
      SELECT 1
      FROM public.inventory_movements AS im
      WHERE im.reference_id = o.id::text
        AND im.movement_type = 'order_reservation'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.order_status_history AS h
      WHERE h.order_id = o.id
        AND h.from_status IS NULL
        AND h.to_status = 'pending_confirmation'
    );
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  RETURN v_normalized + v_deleted + v_inserted;
END;
$function$;

REVOKE ALL ON FUNCTION private.backfill_initial_one_time_cod_order_history()
  FROM PUBLIC, anon, authenticated, service_role;

COMMENT ON FUNCTION private.backfill_initial_one_time_cod_order_history() IS
  'Idempotently reconciles initial history only for transactional one-time COD orders with checkout idempotency, item, matching pending or independently verified/captured COD payment and inventory reservation evidence. Removes only identifiable synthetic events from the earlier broad backfill when that evidence is absent.';

SELECT private.backfill_initial_one_time_cod_order_history();

COMMIT;
