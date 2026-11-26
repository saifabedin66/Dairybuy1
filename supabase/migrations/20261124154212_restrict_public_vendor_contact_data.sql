-- Restore the exact historical migration source recovered from the
-- Production supabase_migrations.schema_migrations ledger.
-- Restrict vendor contact fields while preserving the public vendor fields
-- required by the storefront and milk vendor selector.
BEGIN;

REVOKE SELECT ON TABLE public.vendors FROM anon, authenticated;

GRANT SELECT (
  id,
  name,
  code,
  vendor_type,
  is_approved,
  ordering_enabled
) ON TABLE public.vendors TO anon, authenticated;

COMMIT;
