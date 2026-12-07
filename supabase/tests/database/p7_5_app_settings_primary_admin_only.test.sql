-- P7.5 regression: app_settings is visible only to the verified Primary Admin.
BEGIN;
SELECT extensions.plan(7);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='app_settings'
      AND policyname='app_settings_select_primary_admin'
      AND cmd='SELECT'
      AND roles = ARRAY['authenticated']::name[]
      AND qual ILIKE '%private.is_admin_or_owner%'
  ),
  'app_settings SELECT is limited to authenticated Primary Admin'
);

SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='app_settings'
      AND cmd='SELECT'
      AND policyname <> 'app_settings_select_primary_admin'
  ),
  'no permissive public or customer SELECT policy remains'
);

SELECT extensions.ok(
  has_table_privilege('authenticated', 'public.app_settings', 'SELECT'),
  'authenticated role retains SELECT privilege for guarded Admin page'
);

SELECT extensions.ok(
  NOT has_table_privilege('anon', 'public.app_settings', 'SELECT'),
  'anonymous role has no SELECT privilege'
);

SELECT extensions.ok(
  NOT has_table_privilege('authenticated', 'public.app_settings', 'INSERT')
  AND NOT has_table_privilege('authenticated', 'public.app_settings', 'UPDATE')
  AND NOT has_table_privilege('authenticated', 'public.app_settings', 'DELETE'),
  'authenticated role cannot directly mutate settings'
);

SELECT extensions.ok(
  NOT has_table_privilege('anon', 'public.app_settings', 'INSERT')
  AND NOT has_table_privilege('anon', 'public.app_settings', 'UPDATE')
  AND NOT has_table_privilege('anon', 'public.app_settings', 'DELETE'),
  'anonymous role cannot mutate settings'
);

SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='app_settings'
      AND cmd IN ('INSERT','UPDATE','DELETE','ALL')
  ),
  'no direct API-role write policies remain on settings'
);

SELECT * FROM extensions.finish();
ROLLBACK;
