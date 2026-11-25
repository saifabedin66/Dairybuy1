-- Preserve the owner/admin-only COD fulfillment transition privilege boundary.
-- This RPC must execute the private SECURITY DEFINER implementation as its owner;
-- authenticated customers and legacy staff roles must not call the implementation.
BEGIN;

REVOKE ALL ON FUNCTION private.transition_one_time_cod_order(uuid, public.order_status_enum, text)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.transition_one_time_cod_order(uuid, public.order_status_enum, text)
  SECURITY DEFINER;

REVOKE ALL ON FUNCTION public.transition_one_time_cod_order(uuid, public.order_status_enum, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.transition_one_time_cod_order(uuid, public.order_status_enum, text)
  TO authenticated;

COMMENT ON FUNCTION public.transition_one_time_cod_order(uuid, public.order_status_enum, text) IS
  'Authenticated-only PostgREST entry point for owner/admin COD fulfillment transitions. Runs as SECURITY DEFINER solely to invoke the private transition implementation; that implementation enforces auth.uid(), owner/admin authorization, COD eligibility, valid forward transitions, and audited history. Direct execution of the private implementation is revoked from all API roles.';

COMMIT;
