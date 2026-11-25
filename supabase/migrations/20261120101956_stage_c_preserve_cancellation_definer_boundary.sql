-- Preserve the intentional privilege boundary for customer COD cancellation.
-- The public wrapper is authenticated-only and invokes the private transactional
-- implementation as its owner. Direct invocation of the private function is forbidden.
BEGIN;

REVOKE ALL ON FUNCTION private.cancel_customer_cod_order(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.cancel_customer_cod_order(uuid)
  SECURITY DEFINER;

REVOKE ALL ON FUNCTION public.cancel_customer_cod_order(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_customer_cod_order(uuid)
  TO authenticated;

COMMENT ON FUNCTION public.cancel_customer_cod_order(uuid) IS
  'Authenticated-only PostgREST entry point. Runs as SECURITY DEFINER solely to invoke the private cancellation transaction; that implementation enforces auth.uid(), order ownership, COD/payment/status eligibility, cancellation deadline, inventory release, and audited order history. Direct execution of the private implementation is revoked from all API roles.';

COMMIT;
