-- P4.5 contract for the existing report-only inventory audit RPCs.
BEGIN;
SELECT extensions.plan(9);

SELECT extensions.ok(
  to_regprocedure('public.audit_inventory_stock()') IS NOT NULL
  AND to_regprocedure('private.audit_inventory_stock()') IS NOT NULL,
  'public stock audit wrapper and private implementation exist'
);

SELECT extensions.ok(COALESCE(
  (SELECT NOT p.prosecdef AND p.provolatile='s'
      AND p.proconfig @> ARRAY['search_path=""']
   FROM pg_proc p WHERE p.oid=to_regprocedure('public.audit_inventory_stock()')),
  false),
  'public stock audit wrapper is stable, SECURITY INVOKER and pins an empty search_path'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.audit_inventory_stock()','EXECUTE')
  AND NOT has_function_privilege('anon','public.audit_inventory_stock()','EXECUTE')
  AND NOT has_function_privilege('service_role','public.audit_inventory_stock()','EXECUTE'),
  'only authenticated callers can reach the guarded stock audit wrapper'
);

SELECT extensions.ok(COALESCE(
  (SELECT p.prosecdef AND p.proconfig @> ARRAY['search_path=""']
   FROM pg_proc p WHERE p.oid=to_regprocedure('private.audit_inventory_stock()')),
  false),
  'private stock audit implementation is SECURITY DEFINER with an empty search_path'
);

SELECT extensions.ok(COALESCE(
  position('auth.uid()' IN pg_get_functiondef(to_regprocedure('private.audit_inventory_stock()'))) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef(to_regprocedure('private.audit_inventory_stock()'))) > 0,
  false),
  'private stock audit implementation checks signed-in Admin authorization'
);

SELECT extensions.ok(COALESCE(
  (SELECT NOT p.prosecdef AND p.provolatile='s'
      AND p.proconfig @> ARRAY['search_path=""']
   FROM pg_proc p WHERE p.oid=to_regprocedure('public.audit_inventory_reservations()')),
  false),
  'reservation audit is stable SECURITY INVOKER and pins an empty search_path'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.audit_inventory_reservations()','EXECUTE')
  AND NOT has_function_privilege('anon','public.audit_inventory_reservations()','EXECUTE')
  AND NOT has_function_privilege('service_role','public.audit_inventory_reservations()','EXECUTE'),
  'only authenticated callers can reach the guarded reservation audit'
);

SELECT extensions.ok(COALESCE(
  position('auth.uid()' IN pg_get_functiondef(to_regprocedure('public.audit_inventory_reservations()'))) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef(to_regprocedure('public.audit_inventory_reservations()'))) > 0,
  false),
  'reservation audit checks signed-in Admin authorization at the database boundary'
);

SELECT extensions.ok(COALESCE(
  pg_get_functiondef(to_regprocedure('private.audit_inventory_stock()')) !~* '\m(INSERT|UPDATE|DELETE|TRUNCATE)\M'
  AND pg_get_functiondef(to_regprocedure('public.audit_inventory_reservations()')) !~* '\m(INSERT|UPDATE|DELETE|TRUNCATE)\M',
  false),
  'both audit implementations remain report-only with no mutation statements'
);

SELECT * FROM extensions.finish();
ROLLBACK;
