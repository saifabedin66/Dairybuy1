-- P0 RBAC contract for a single primary Super Admin.
-- Legacy enum labels remain for migration compatibility but confer no privilege.
BEGIN;
SELECT extensions.plan(16);

SELECT extensions.ok(
  to_regprocedure('public.rls_auto_enable()') IS NOT NULL,
  'RLS auto-enable event trigger function exists'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.rls_auto_enable()'::regprocedure),
  'RLS auto-enable event trigger function is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=pg_catalog']
   FROM pg_proc WHERE oid='public.rls_auto_enable()'::regprocedure),
  'RLS auto-enable function pins search_path'
);
SELECT extensions.ok(
  (SELECT evtenabled='O' AND evtevent='ddl_command_end'
      AND evttags @> ARRAY['CREATE TABLE','CREATE TABLE AS','SELECT INTO']::text[]
   FROM pg_event_trigger
   WHERE evtname='ensure_rls' AND evtfoid='public.rls_auto_enable()'::regprocedure),
  'RLS auto-enable event trigger is active for public table creation'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.rls_auto_enable()','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE')
  AND NOT has_function_privilege('service_role','public.rls_auto_enable()','EXECUTE'),
  'API and service roles cannot directly execute the RLS event trigger'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relrowsecurity
  ),
  'all public tables have RLS enabled'
);
SELECT extensions.ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid='public.is_staff()'::regprocedure),
  'public is_staff wrapper remains SECURITY INVOKER'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.is_staff()'::regprocedure),
  'private is_staff implementation is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.is_staff()'::regprocedure),
  'private is_staff uses an empty search_path'
);
SELECT extensions.ok(
  position('private.is_admin_or_owner' IN pg_get_functiondef('private.is_staff()'::regprocedure)) > 0,
  'private is_staff delegates to the primary Admin authorization helper'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.has_staff_permission(public.staff_permission_enum)'::regprocedure),
  'private has_staff_permission is SECURITY DEFINER'
);
SELECT extensions.ok(
  position('private.is_admin_or_owner' IN pg_get_functiondef('private.has_staff_permission(public.staff_permission_enum)'::regprocedure)) > 0,
  'staff permissions delegate to the primary Admin authorization helper'
);
SELECT extensions.ok(
  position('dairybuy@gmail.com' IN pg_get_functiondef('private.is_admin_or_owner()'::regprocedure)) > 0,
  'database Admin authorization is bound to the confirmed primary email'
);
SELECT extensions.ok(
  position('SELECT false' IN pg_get_functiondef('private.is_owner()'::regprocedure)) > 0,
  'legacy owner role cannot create another privileged login'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM pg_policies
   WHERE schemaname='public' AND tablename='user_roles'
     AND cmd IN ('INSERT','UPDATE','DELETE','ALL')),
  0,
  'user_roles has no authenticated write policies'
);
SELECT extensions.ok(
  has_table_privilege('authenticated','public.user_roles','SELECT')
  AND NOT has_table_privilege('authenticated','public.user_roles','INSERT')
  AND NOT has_table_privilege('authenticated','public.user_roles','UPDATE')
  AND NOT has_table_privilege('authenticated','public.user_roles','DELETE')
  AND NOT has_table_privilege('authenticated','public.user_roles','TRUNCATE'),
  'authenticated users retain RLS-filtered reads but cannot mutate role assignments'
);

SELECT * FROM extensions.finish();
ROLLBACK;
