-- P3.2 follow-up: assignment is a prerequisite for dispatch, not customer receipt confirmation.
-- Customers must still be able to confirm receipt after the Primary Admin dispatches an order.
BEGIN;

CREATE OR REPLACE FUNCTION private.enforce_primary_admin_one_time_dispatch_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
BEGIN
  IF NEW.order_type='one_time' AND NEW.payment_method='cod'
     AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.status='out_for_delivery' THEN
    IF v_actor IS NULL OR NOT private.is_admin_or_owner() OR NOT EXISTS (
      SELECT 1
      FROM public.delivery_assignment_orders dao
      JOIN public.delivery_assignments da ON da.id=dao.delivery_assignment_id
      WHERE dao.order_id=NEW.id
        AND da.staff_id=v_actor
        AND da.status IN ('assigned','in_progress','completed')
    ) THEN
      RAISE EXCEPTION 'Assign this COD order to the Primary Admin dispatch run before dispatch'
        USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.enforce_primary_admin_one_time_dispatch_assignment()
  FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
