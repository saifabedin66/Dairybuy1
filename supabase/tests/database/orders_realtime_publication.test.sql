-- Orders realtime publication contract.
-- Verify the table is published for postgres_changes and uses full replica
-- identity so RLS is evaluated against the previous row on UPDATE.
BEGIN;
SELECT extensions.plan(2);

SELECT extensions.ok(
  EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'orders'
  ),
  'orders is published to supabase_realtime'
);

SELECT extensions.ok(
  (SELECT relreplident FROM pg_class WHERE oid = 'public.orders'::regclass) = 'f',
  'orders uses replica identity full for RLS-scoped realtime updates'
);

SELECT * FROM extensions.finish();
ROLLBACK;
