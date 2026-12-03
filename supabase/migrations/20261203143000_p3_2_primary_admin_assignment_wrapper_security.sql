-- P3.2 follow-up: allow authenticated callers through the guarded public wrapper.
-- The private implementation performs the actual Primary Admin authorization check.
BEGIN;

CREATE OR REPLACE FUNCTION public.assign_cod_order_to_primary_admin(p_order_id uuid)
RETURNS TABLE(delivery_assignment_id uuid,assignment_order_id uuid,order_id uuid,was_replayed boolean)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT * FROM private.assign_cod_order_to_primary_admin(p_order_id);
$wrapper$;

REVOKE ALL ON FUNCTION public.assign_cod_order_to_primary_admin(uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.assign_cod_order_to_primary_admin(uuid)
  TO authenticated;

COMMENT ON FUNCTION public.assign_cod_order_to_primary_admin(uuid) IS
'Guarded SECURITY DEFINER entry point for Primary Admin COD assignment. The private implementation validates auth.uid() and the single-Admin authorization boundary.';

COMMIT;
