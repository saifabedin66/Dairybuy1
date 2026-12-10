-- D6 (deferred Batch 4 hardening): public.orders keeps customer read access but
-- no direct authenticated write path. Order mutations must stay in the audited
-- SECURITY DEFINER RPCs.
BEGIN;
SELECT extensions.plan(4);

SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.orders','UPDATE'),
  'authenticated role no longer holds a direct UPDATE grant on public.orders'
);

SELECT extensions.ok(
  has_table_privilege('authenticated','public.orders','SELECT'),
  'authenticated customers retain RLS-scoped read access to public.orders'
);

SELECT extensions.ok(
  NOT has_table_privilege('anon','public.orders','UPDATE')
  AND NOT has_table_privilege('anon','public.orders','SELECT'),
  'anonymous callers hold no direct order grants'
);

SELECT extensions.ok(
  NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname='public' AND tablename='orders' AND cmd='UPDATE'
  ),
  'no UPDATE policy remains that could re-open direct order mutation'
);

SELECT * FROM extensions.finish();
ROLLBACK;
