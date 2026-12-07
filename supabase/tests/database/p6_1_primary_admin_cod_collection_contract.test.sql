-- P6.1 Primary Admin-only, database-authoritative one-time COD collection contract.
BEGIN;
SELECT extensions.plan(9);

SELECT extensions.ok(
  to_regprocedure('public.record_primary_admin_cod_collection(uuid,text,text)') IS NOT NULL,
  'Primary Admin COD collection RPC exists without a caller-supplied amount'
);

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='private.record_primary_admin_cod_collection(uuid,text,text)'::regprocedure),
  'private Primary Admin collection implementation is SECURITY DEFINER with pinned search_path'
);

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='public.record_primary_admin_cod_collection(uuid,text,text)'::regprocedure),
  'public collection wrapper is SECURITY DEFINER with pinned search_path'
);

SELECT extensions.ok(
  has_function_privilege(
    'authenticated',
    'public.record_primary_admin_cod_collection(uuid,text,text)',
    'EXECUTE'
  ),
  'authenticated callers can reach the guarded Primary Admin collection RPC'
);

SELECT extensions.ok(
  NOT has_function_privilege(
    'anon',
    'public.record_primary_admin_cod_collection(uuid,text,text)',
    'EXECUTE'
  ),
  'anonymous callers cannot record COD cash'
);

SELECT extensions.ok(
  NOT has_function_privilege(
    'authenticated',
    'private.record_primary_admin_cod_collection(uuid,text,text)',
    'EXECUTE'
  ),
  'authenticated callers cannot bypass the public collection wrapper'
);

SELECT extensions.ok(
  position('private.is_admin_or_owner()' IN
    pg_get_functiondef('private.record_primary_admin_cod_collection(uuid,text,text)'::regprocedure)) > 0
  AND position('da.staff_id' IN
    pg_get_functiondef('private.record_primary_admin_cod_collection(uuid,text,text)'::regprocedure)) = 0,
  'collection authorization is Primary Admin-only and has no delivery-staff bypass'
);

SELECT extensions.ok(
  position('v_order.total_paise' IN
    pg_get_functiondef('private.record_primary_admin_cod_collection(uuid,text,text)'::regprocedure)) > 0
  AND position('private.record_cod_cash_collection' IN
    pg_get_functiondef('private.record_primary_admin_cod_collection(uuid,text,text)'::regprocedure)) > 0,
  'collection amount is derived from the locked authoritative order total'
);

SELECT extensions.ok(
  position('IS DISTINCT FROM v_order_total' IN
    pg_get_functiondef('public.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure)) > 0
  AND position('private.record_primary_admin_cod_collection' IN
    pg_get_functiondef('public.record_cod_cash_collection(uuid,integer,text,text)'::regprocedure)) > 0,
  'legacy RPC rejects client amount mismatches and delegates to the Primary Admin boundary'
);

SELECT * FROM extensions.finish();
ROLLBACK;
