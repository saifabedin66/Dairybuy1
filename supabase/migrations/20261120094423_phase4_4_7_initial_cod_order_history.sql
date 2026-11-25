-- Phase 4.4.7: record the initial state of every one-time COD order.
-- The order timeline must begin when the order is created, not only after its first transition.
BEGIN;

CREATE OR REPLACE FUNCTION private.record_initial_one_time_cod_order_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.order_type = 'one_time'
     AND NEW.payment_method = 'cod'
     AND NEW.status = 'pending_confirmation' THEN
    INSERT INTO public.order_status_history (
      order_id, from_status, to_status, changed_by, note, created_at
    )
    VALUES (
      NEW.id, NULL, NEW.status, NEW.customer_id, 'Order placed', NEW.created_at
    );
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.record_initial_one_time_cod_order_history()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_orders_initial_cod_status_history ON public.orders;
CREATE TRIGGER trg_orders_initial_cod_status_history
AFTER INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION private.record_initial_one_time_cod_order_history();

-- Existing COD orders receive their missing initial event at the original
-- order timestamp. Existing transition events remain unchanged.
INSERT INTO public.order_status_history (
  order_id, from_status, to_status, changed_by, note, created_at
)
SELECT
  o.id, NULL, 'pending_confirmation', o.customer_id,
  'Order placed (history backfill)', o.created_at
FROM public.orders AS o
WHERE o.order_type = 'one_time'
  AND o.payment_method = 'cod'
  AND NOT EXISTS (
    SELECT 1
    FROM public.order_status_history AS h
    WHERE h.order_id = o.id
      AND h.from_status IS NULL
      AND h.to_status = 'pending_confirmation'
  );

COMMENT ON FUNCTION private.record_initial_one_time_cod_order_history() IS
  'Writes the initial pending_confirmation event for newly created one-time COD orders; historical missing events are backfilled by migration.';

COMMIT;
