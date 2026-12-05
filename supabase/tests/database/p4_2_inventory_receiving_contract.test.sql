-- P4.2 database boundary contract for physical stock receiving.
-- This is a focused definition-level guard; behavioural RPC fixtures remain a required CI gate.
BEGIN;
SELECT extensions.plan(6);

SELECT extensions.ok(
  to_regprocedure('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)') IS NOT NULL,
  'private receipt implementation exists'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure),
  'receipt implementation remains SECURITY DEFINER'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure
  ), 'pv.is_orderable IS NOT TRUE') > 0,
  'receipt RPC rejects non-orderable product variants'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure
  ), 'p.is_active IS NOT TRUE') > 0,
  'receipt RPC rejects inactive products'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure
  ), 'p.product_type::text <> ''grocery_dairy''') > 0,
  'receipt RPC rejects standard milk and canteen milk product types'
);

SELECT extensions.ok(
  has_function_privilege(
    'authenticated',
    'private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)',
    'EXECUTE'
  )
  AND NOT has_function_privilege(
    'anon',
    'private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)',
    'EXECUTE'
  ),
  'authenticated invoker wrapper can call the guarded private receipt implementation; anon cannot'
);

SELECT * FROM extensions.finish();
ROLLBACK;
