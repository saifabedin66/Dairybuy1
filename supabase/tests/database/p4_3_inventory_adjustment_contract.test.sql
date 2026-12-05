-- P4.3 database-boundary checks for physical stock adjustments.
BEGIN;
SELECT extensions.plan(8);

SELECT extensions.ok(
  to_regprocedure('private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)') IS NOT NULL,
  'private adjustment implementation exists'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure),
  'adjustment implementation remains SECURITY DEFINER'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), 'pv.is_orderable IS NOT TRUE') > 0,
  'adjustment RPC rejects non-orderable product variants'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), 'p.is_active IS NOT TRUE') > 0,
  'adjustment RPC rejects inactive products'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), 'p.product_type::text <> ''grocery_dairy''') > 0,
  'adjustment RPC rejects milk and non-grocery product types'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), '1000000') > 0,
  'adjustment RPC enforces the one-million-unit quantity boundary'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), 'FOR UPDATE') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), 'v_new_available<v_inventory.reserved_stock') > 0,
  'adjustment RPC locks inventory and preserves the reserved-stock floor'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), 'inventory-adjustment:') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ), 'request_fingerprint') > 0,
  'adjustment RPC preserves actor-scoped payload-aware idempotency'
);

SELECT * FROM extensions.finish();
ROLLBACK;
