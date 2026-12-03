-- P3.2: primary Admin is the sole delivery operator for one-time and subscription deliveries.
-- Reuse the existing delivery assignment and COD link tables; do not create staff identities.

BEGIN;

CREATE OR REPLACE FUNCTION private.assign_cod_order_to_primary_admin(p_order_id uuid)
RETURNS TABLE(delivery_assignment_id uuid, assignment_order_id uuid, order_id uuid, was_replayed boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_assignment public.delivery_assignments%ROWTYPE;
  v_link public.delivery_assignment_orders%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order is required' USING ERRCODE='22023';
  END IF;

  SELECT o.* INTO v_order
  FROM public.orders o
  WHERE o.id=p_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE='P0002';
  END IF;
  IF v_order.order_type<>'one_time' OR v_order.payment_method<>'cod'
     OR v_order.status NOT IN ('processing','out_for_delivery') THEN
    RAISE EXCEPTION 'Only processing one-time COD orders can be assigned for dispatch'
      USING ERRCODE='23514';
  END IF;

  SELECT dao.* INTO v_link
  FROM public.delivery_assignment_orders dao
  JOIN public.delivery_assignments da ON da.id=dao.delivery_assignment_id
  WHERE dao.order_id=v_order.id
    AND da.staff_id=v_actor
    AND da.status IN ('assigned','in_progress','completed')
  FOR UPDATE OF dao;
  IF FOUND THEN
    RETURN QUERY SELECT v_link.delivery_assignment_id,v_link.id,v_order.id,true;
    RETURN;
  END IF;

  -- Serialize creation for the same Admin/date/slot/area so concurrent order
  -- assignment requests reuse one dispatch run rather than creating duplicates.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      v_actor::text||':'||v_order.delivery_date::text||':'||
      v_order.delivery_slot_id::text||':'||v_order.service_area_id::text,0
    )
  );

  SELECT da.* INTO v_assignment
  FROM public.delivery_assignments da
  WHERE da.staff_id=v_actor
    AND da.delivery_date=v_order.delivery_date
    AND da.delivery_slot_id=v_order.delivery_slot_id
    AND da.service_area_id=v_order.service_area_id
    AND da.status IN ('assigned','in_progress')
  ORDER BY da.assigned_at DESC,da.id
  LIMIT 1
  FOR UPDATE;

  IF NOT FOUND THEN
    INSERT INTO public.delivery_assignments(
      staff_id,delivery_date,delivery_slot_id,service_area_id,status,assigned_at
    ) VALUES (
      v_actor,v_order.delivery_date,v_order.delivery_slot_id,v_order.service_area_id,
      'assigned',pg_catalog.now()
    )
    RETURNING * INTO v_assignment;
  END IF;

  SELECT assigned.assignment_order_id INTO v_link.id
  FROM private.assign_cod_order_to_delivery(v_assignment.id,v_order.id) assigned;

  SELECT dao.* INTO v_link
  FROM public.delivery_assignment_orders dao
  WHERE dao.order_id=v_order.id;

  RETURN QUERY SELECT v_assignment.id,v_link.id,v_order.id,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.assign_cod_order_to_primary_admin(uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.assign_cod_order_to_primary_admin(p_order_id uuid)
RETURNS TABLE(delivery_assignment_id uuid,assignment_order_id uuid,order_id uuid,was_replayed boolean)
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $wrapper$
  SELECT * FROM private.assign_cod_order_to_primary_admin(p_order_id);
$wrapper$;

REVOKE ALL ON FUNCTION public.assign_cod_order_to_primary_admin(uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.assign_cod_order_to_primary_admin(uuid)
  TO authenticated;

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
     AND NEW.status IN ('out_for_delivery','delivered') THEN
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

DROP TRIGGER IF EXISTS enforce_primary_admin_one_time_dispatch_assignment ON public.orders;
CREATE TRIGGER enforce_primary_admin_one_time_dispatch_assignment
BEFORE UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION private.enforce_primary_admin_one_time_dispatch_assignment();

CREATE OR REPLACE FUNCTION private.sync_primary_admin_dispatch_run_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_assignment_id uuid;
BEGIN
  IF NEW.order_type='one_time' AND NEW.payment_method='cod'
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    SELECT dao.delivery_assignment_id INTO v_assignment_id
    FROM public.delivery_assignment_orders dao
    WHERE dao.order_id=NEW.id;

    IF v_assignment_id IS NOT NULL AND NEW.status='out_for_delivery' THEN
      UPDATE public.delivery_assignments
      SET status='in_progress'
      WHERE id=v_assignment_id AND status='assigned';
    ELSIF v_assignment_id IS NOT NULL AND NEW.status='delivered' THEN
      UPDATE public.delivery_assignments da
      SET status='completed',completed_at=pg_catalog.now()
      WHERE da.id=v_assignment_id
        AND NOT EXISTS (
          SELECT 1
          FROM public.delivery_assignment_orders dao
          JOIN public.orders o ON o.id=dao.order_id
          WHERE dao.delivery_assignment_id=da.id
            AND o.status<>'delivered'
        );
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.sync_primary_admin_dispatch_run_status()
  FROM PUBLIC,anon,authenticated,service_role;

DROP TRIGGER IF EXISTS sync_primary_admin_dispatch_run_status ON public.orders;
CREATE TRIGGER sync_primary_admin_dispatch_run_status
AFTER UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION private.sync_primary_admin_dispatch_run_status();

COMMENT ON FUNCTION public.assign_cod_order_to_primary_admin(uuid) IS
'Atomically assigns a one-time COD order to the authenticated Primary Admin. Reuses one active delivery run per date, slot and service area; records the order link and audit event.';

COMMIT;
