-- Remove unnecessary SECURITY DEFINER from two public RPCs.
-- Their existing grants and RLS policies already provide the required access:
--   * audit_inventory_reservations: authenticated SELECT grants + admin-only RLS
--   * set_customer_default_address: authenticated SELECT/UPDATE grants + own-row RLS
-- The three transactional COD entry points remain SECURITY DEFINER intentionally;
-- their private implementations enforce auth.uid(), ownership/role, and state checks.
BEGIN;

ALTER FUNCTION public.audit_inventory_reservations() SECURITY INVOKER;
ALTER FUNCTION public.set_customer_default_address(uuid) SECURITY INVOKER;

COMMIT;
