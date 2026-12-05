-- P3.2 primary-Admin dispatch contract and authorization regression.
BEGIN;
SELECT extensions.plan(14);

SELECT extensions.ok(
  to_regprocedure('public.assign_cod_order_to_primary_admin(uuid)') IS NOT NULL,
  'Primary Admin one-time COD assignment RPC exists'
);
SELECT extensions.ok(
  to_regprocedure('private.assign_cod_order_to_primary_admin(uuid)') IS NOT NULL,
  'private assignment implementation exists'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.assign_cod_order_to_primary_admin(uuid)'::regprocedure),
  'private assignment implementation is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.assign_cod_order_to_primary_admin(uuid)'::regprocedure),
  'private assignment implementation pins an empty search_path'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.assign_cod_order_to_primary_admin(uuid)','EXECUTE'),
  'anonymous users cannot assign delivery orders'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.assign_cod_order_to_primary_admin(uuid)','EXECUTE'),
  'authenticated callers reach the guarded assignment wrapper'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.assign_cod_order_to_primary_admin(uuid)','EXECUTE'),
  'authenticated users cannot call the private assignment implementation directly'
);
SELECT extensions.ok(
  to_regprocedure('private.enforce_primary_admin_one_time_dispatch_assignment()') IS NOT NULL,
  'dispatch guard trigger function exists'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='enforce_primary_admin_one_time_dispatch_assignment'
    AND tgrelid='public.orders'::regclass AND NOT tgisinternal),
  'one-time COD dispatch is guarded by an order trigger'
);
SELECT extensions.ok(
  to_regprocedure('private.sync_primary_admin_dispatch_run_status()') IS NOT NULL,
  'dispatch run status synchronization exists'
);
SELECT extensions.ok(
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='sync_primary_admin_dispatch_run_status'
    AND tgrelid='public.orders'::regclass AND NOT tgisinternal),
  'dispatch run status follows one-time order completion'
);
SELECT extensions.ok(
  pg_get_functiondef('private.assign_cod_order_to_primary_admin(uuid)'::regprocedure)
    LIKE '%private.assign_cod_order_to_delivery%',
  'assignment reuses the existing normalized COD assignment and audit RPC'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.assign_cod_order_to_primary_admin(uuid)'::regprocedure),
  'public assignment wrapper is SECURITY DEFINER and delegates to guarded private logic'
);
SELECT extensions.ok(
  position('NEW.status=''out_for_delivery''' in
    pg_get_functiondef('private.enforce_primary_admin_one_time_dispatch_assignment()'::regprocedure)) > 0
  AND position('NEW.status=''delivered''' in
    pg_get_functiondef('private.enforce_primary_admin_one_time_dispatch_assignment()'::regprocedure)) = 0,
  'assignment is required for dispatch but does not block customer delivery confirmation'
);

SELECT * FROM extensions.finish();
ROLLBACK;
