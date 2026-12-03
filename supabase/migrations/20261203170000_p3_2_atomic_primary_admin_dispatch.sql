-- P3.2: make Primary Admin assignment + dispatch a single transaction.
-- A failed state transition must roll back the assignment link and dispatch run.
BEGIN;

CREATE OR REPLACE FUNCTION private.dispatch_one_time_cod_order_as_primary_admin(
  p_order_id uuid,
  p_note text DEFAULT NULL
)
RETURNS TABLE(
  order_id uuid,
  previous_status public.order_status_enum,
  resulting_status public.order_status_enum,
  was_already_applied boolean,
  delivery_assignment_id uuid,
  assignment_order_id uuid,
  assignment_was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_assignment record;
  v_transition record;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_assignment
  FROM private.assign_cod_order_to_primary_admin(p_order_id);

  SELECT * INTO v_transition
  FROM private.transition_one_time_cod_order(
    p_order_id,
    'out_for_delivery'::public.order_status_enum,
    p_note
  );

  RETURN QUERY SELECT
    v_transition.order_id,
    v_transition.previous_status,
    v_transition.resulting_status,
    v_transition.was_already_applied,
    v_assignment.delivery_assignment_id,
    v_assignment.assignment_order_id,
    v_assignment.was_replayed;
END;
$function$;

REVOKE ALL ON FUNCTION private.dispatch_one_time_cod_order_as_primary_admin(uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.dispatch_one_time_cod_order_as_primary_admin(
  p_order_id uuid,
  p_note text DEFAULT NULL
)
RETURNS TABLE(
  order_id uuid,
  previous_status public.order_status_enum,
  resulting_status public.order_status_enum,
  was_already_applied boolean,
  delivery_assignment_id uuid,
  assignment_order_id uuid,
  assignment_was_replayed boolean
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT * FROM private.dispatch_one_time_cod_order_as_primary_admin(p_order_id,p_note);
$wrapper$;

REVOKE ALL ON FUNCTION public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.dispatch_subscription_delivery_as_primary_admin(
  p_delivery_id uuid
)
RETURNS TABLE(
  delivery_id uuid,
  assigned_staff_id uuid,
  delivery_status public.delivery_status_enum,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_assignment record;
  v_dispatch record;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;

  SELECT * INTO v_assignment
  FROM private.assign_subscription_delivery(p_delivery_id,auth.uid());

  SELECT * INTO v_dispatch
  FROM private.start_subscription_delivery(p_delivery_id);

  RETURN QUERY SELECT
    v_dispatch.delivery_id,
    v_assignment.assigned_staff_id,
    v_dispatch.delivery_status,
    (v_assignment.was_replayed OR v_dispatch.was_replayed);
END;
$function$;

REVOKE ALL ON FUNCTION private.dispatch_subscription_delivery_as_primary_admin(uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.dispatch_subscription_delivery_as_primary_admin(
  p_delivery_id uuid
)
RETURNS TABLE(
  delivery_id uuid,
  assigned_staff_id uuid,
  delivery_status public.delivery_status_enum,
  was_replayed boolean
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT * FROM private.dispatch_subscription_delivery_as_primary_admin(p_delivery_id);
$wrapper$;

REVOKE ALL ON FUNCTION public.dispatch_subscription_delivery_as_primary_admin(uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.dispatch_subscription_delivery_as_primary_admin(uuid)
  TO authenticated;

COMMENT ON FUNCTION public.dispatch_one_time_cod_order_as_primary_admin(uuid,text) IS
'Atomically records the authenticated Primary Admin assignment and advances a one-time COD order to out_for_delivery. Assignment, order transition, status history and audit evidence commit or roll back together.';
COMMENT ON FUNCTION public.dispatch_subscription_delivery_as_primary_admin(uuid) IS
'Atomically assigns the authenticated Primary Admin and starts a generated subscription delivery. Existing subscription status, order history and inventory state machines remain authoritative.';

COMMIT;
