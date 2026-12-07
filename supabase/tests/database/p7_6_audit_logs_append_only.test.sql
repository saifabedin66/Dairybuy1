-- P7.6.1 regression: API roles cannot mutate audit history directly.
BEGIN;
SELECT extensions.plan(11);

SELECT extensions.ok(
  NOT has_table_privilege('anon','public.audit_logs','INSERT')
  AND NOT has_table_privilege('authenticated','public.audit_logs','INSERT'),
  'anon and authenticated cannot directly insert audit rows'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.audit_logs','UPDATE')
  AND NOT has_table_privilege('authenticated','public.audit_logs','UPDATE'),
  'anon and authenticated cannot update audit rows'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.audit_logs','DELETE')
  AND NOT has_table_privilege('authenticated','public.audit_logs','DELETE'),
  'anon and authenticated cannot delete audit rows'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.audit_logs','TRUNCATE')
  AND NOT has_table_privilege('authenticated','public.audit_logs','TRUNCATE'),
  'anon and authenticated cannot truncate audit history'
);
SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public'
      AND tablename='audit_logs'
      AND cmd IN ('INSERT','UPDATE','DELETE','ALL')
  ),
  'audit_logs has no API write policies'
);
SELECT extensions.ok(
  has_table_privilege('authenticated','public.audit_logs','SELECT'),
  'authenticated SELECT privilege remains available for RLS-filtered Admin reads'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.audit_logs','SELECT'),
  'anonymous users cannot read audit history'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.audit_logs'::regclass),
  'audit_logs RLS remains enabled'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='private.write_admin_audit_log(text,text,text,jsonb,jsonb)'::regprocedure),
  'private audit writer remains SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.write_admin_audit_log(text,text,text,jsonb,jsonb)'::regprocedure),
  'private audit writer retains an empty search_path'
);
SELECT extensions.ok(
  (
    SELECT p.proowner = c.relowner
      AND NOT c.relforcerowsecurity
    FROM pg_proc p
    JOIN pg_class c ON c.oid='public.audit_logs'::regclass
    WHERE p.oid='private.write_admin_audit_log(text,text,text,jsonb,jsonb)'::regprocedure
  ),
  'private writer owner retains table-owner RLS bypass for atomic audit inserts'
);

SELECT * FROM extensions.finish();
ROLLBACK;
