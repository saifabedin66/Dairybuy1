-- Preserve the intentional privilege boundary for transactional COD order creation.
-- The public RPC is authenticated-only and delegates to a private SECURITY DEFINER
-- implementation that validates auth.uid() and customer ownership. Unlike ordinary
-- private SQL helpers, this implementation must remain inaccessible directly.
BEGIN;

REVOKE ALL ON FUNCTION private.create_cod_order(uuid,uuid,date,uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.create_cod_order(uuid,uuid,date,uuid,text)
  SECURITY DEFINER;

REVOKE ALL ON FUNCTION public.create_cod_order(uuid,uuid,date,uuid,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_cod_order(uuid,uuid,date,uuid,text)
  TO authenticated;

COMMENT ON FUNCTION public.create_cod_order(uuid,uuid,date,uuid,text) IS
  'Authenticated-only PostgREST entry point. Runs as SECURITY DEFINER solely to invoke the private COD transaction implementation; that implementation enforces auth.uid(), customer ownership, checkout validation, and inventory reservation. Direct execution of the private implementation is revoked from all API roles.';

COMMIT;
