-- P6.3 Primary Admin COD closeout summary contract.
BEGIN;
SELECT extensions.plan(11);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_cod_closeout_summary(date,date,uuid,uuid)') IS NOT NULL,
  'Primary Admin COD closeout summary RPC exists'
);

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure),
  'private closeout summary implementation is SECURITY DEFINER with pinned search_path'
);

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='public.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure),
  'public closeout summary wrapper is SECURITY DEFINER with pinned search_path'
);

SELECT extensions.ok(
  has_function_privilege('authenticated',
    'public.get_admin_cod_closeout_summary(date,date,uuid,uuid)','EXECUTE'),
  'authenticated callers can reach the guarded closeout summary RPC'
);

SELECT extensions.ok(
  NOT has_function_privilege('anon',
    'public.get_admin_cod_closeout_summary(date,date,uuid,uuid)','EXECUTE'),
  'anonymous callers cannot read COD closeout summaries'
);

SELECT extensions.ok(
  NOT has_function_privilege('authenticated',
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)','EXECUTE'),
  'authenticated callers cannot bypass the public closeout summary wrapper'
);

SELECT extensions.ok(
  position('auth.uid()' IN pg_get_functiondef(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'closeout summary checks the authenticated Primary Admin identity'
);

SELECT extensions.ok(
  position('o.order_type = ''one_time''' IN pg_get_functiondef(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('o.payment_method = ''cod''' IN pg_get_functiondef(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('o.status = ''delivered''' IN pg_get_functiondef(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'summary is restricted to delivered one-time COD orders'
);

SELECT extensions.ok(
  position('collection_unrecorded_count' IN pg_get_function_result(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('unrecorded_expected_total_paise' IN pg_get_function_result(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('absolute_collection_variance_paise' IN pg_get_function_result(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'summary contract distinguishes missing collections and absolute collection variance'
);

SELECT extensions.ok(
  position('GROUP BY o.delivery_date,o.service_area_id,sa.name,ds.label' IN
    pg_get_functiondef('private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0
  AND position('p_to_date - p_from_date > 366' IN
    pg_get_functiondef('private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'summary groups by delivery date, area and slot and bounds the requested date range'
);

SELECT extensions.ok(
  position('o.total_paise > 0' IN pg_get_functiondef(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::regprocedure)) > 0,
  'closeout excludes fully wallet-settled orders with zero COD payable while retaining positive remaining COD totals'
);

SELECT * FROM extensions.finish();
ROLLBACK;
