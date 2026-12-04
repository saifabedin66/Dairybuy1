-- Phase 4.4.2 inventory lock-order regression.
-- Structural assertions for the production RPC; the shell harness separately
-- exercises concurrent PostgreSQL sessions against the same row-lock strategy.
BEGIN;
SELECT extensions.plan(8);

SELECT extensions.ok(
  to_regprocedure('private.create_cod_order(uuid,uuid,date,uuid,text)') IS NOT NULL,
  'private COD order implementation exists'
);
SELECT extensions.ok(
  to_regprocedure('public.create_cod_order(uuid,uuid,date,uuid,text)') IS NOT NULL,
  'authenticated PostgREST wrapper exists'
);

SELECT extensions.ok(
  position('dby_required_stock' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0,
  'RPC aggregates inventory requirements before reservation'
);
SELECT extensions.ok(
  position('ORDER BY i.id' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('FOR UPDATE OF i' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0,
  'RPC locks inventory rows in deterministic inventory.id order'
);
SELECT extensions.ok(
  position('v_lines <> (SELECT count(*) FROM pg_temp.dby_required_stock)' IN
    pg_get_functiondef('private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure)) > 0,
  'RPC fails closed when any required inventory row is missing'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE')
  AND has_function_privilege('authenticated','public.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE'),
  'only authenticated users can execute public wrapper, private implementation stays inaccessible'
);

SELECT extensions.ok(
  position('v_delivery_total:=0;' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('v_total:=v_subtotal+v_delivery_total' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('SET delivery_fee=v_delivery_total' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('ORDER BY variant_id,COALESCE(vendor_id' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0,
  'COD RPC preserves FREE delivery and deterministic zero-fee order-item snapshots'
);

SELECT extensions.ok(
  position('SELECT l.variant_id, sum(l.quantity)::integer' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) > 0
  AND position('SELECT l.one_variant_id' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) = 0
  AND position('SELECT l.half_variant_id' IN pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure
  )) = 0,
  'COD checkout reserves physical stock only for non-milk lines; centrally supplied milk is excluded'
);

SELECT * FROM extensions.finish();
ROLLBACK;
