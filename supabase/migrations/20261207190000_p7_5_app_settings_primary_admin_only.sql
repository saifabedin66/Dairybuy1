-- P7.5: app_settings is an Admin-only reference/configuration table.
-- Customers and anonymous visitors must never read it directly. Future writes
-- must use a narrow Primary-Admin RPC that records its audit event atomically.
BEGIN;

DROP POLICY IF EXISTS app_settings_read_all ON public.app_settings;
DROP POLICY IF EXISTS app_settings_select_primary_admin ON public.app_settings;
DROP POLICY IF EXISTS app_settings_modify_admin_only ON public.app_settings;
DROP POLICY IF EXISTS app_settings_modify_admin_only_insert ON public.app_settings;
DROP POLICY IF EXISTS app_settings_modify_admin_only_update ON public.app_settings;
DROP POLICY IF EXISTS app_settings_modify_admin_only_delete ON public.app_settings;

CREATE POLICY app_settings_select_primary_admin
ON public.app_settings
FOR SELECT
TO authenticated
USING ((SELECT private.is_admin_or_owner()));

-- No direct table writes from API roles. P7.6 will introduce a bounded,
-- security-definer write RPC with optimistic concurrency and atomic audit.
REVOKE ALL PRIVILEGES ON TABLE public.app_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.app_settings TO authenticated;

COMMIT;
