-- Phase 4.6.1 physical inventory receipt and adjustment security contract.
BEGIN;
SELECT extensions.plan(17);

SELECT extensions.diag(pg_catalog.format(
  'receipt wrapper definer=%s acl=%s anon=%s authenticated=%s private authenticated=%s private acl=%s',
  (SELECT prosecdef FROM pg_proc WHERE oid='public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure),
  (SELECT proacl::text FROM pg_proc WHERE oid='public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure),
  has_function_privilege('anon','public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)','EXECUTE'),
  has_function_privilege('authenticated','public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)','EXECUTE'),
  has_function_privilege('authenticated','private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)','EXECUTE'),
  (SELECT proacl::text FROM pg_proc WHERE oid='private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure)
));
SELECT extensions.diag(pg_catalog.format(
  'adjustment wrapper definer=%s acl=%s anon=%s authenticated=%s private authenticated=%s private acl=%s',
  (SELECT prosecdef FROM pg_proc WHERE oid='public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure),
  (SELECT proacl::text FROM pg_proc WHERE oid='public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure),
  has_function_privilege('anon','public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)','EXECUTE'),
  has_function_privilege('authenticated','public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)','EXECUTE'),
  has_function_privilege('authenticated','private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)','EXECUTE'),
  (SELECT proacl::text FROM pg_proc WHERE oid='private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure)
));

SELECT extensions.ok(
  to_regprocedure('public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)') IS NOT NULL
  AND to_regprocedure('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)') IS NOT NULL,
  'vendor stock receipt RPC wrapper and private implementation exist'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure)
  AND position('auth.uid()' IN pg_get_functiondef('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure)) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure)) > 0,
  'receipt implementation is SECURITY DEFINER with an explicit signed-in admin/owner check'
);

SELECT extensions.ok(
  NOT has_function_privilege('anon','public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)','EXECUTE'),
  'anonymous callers cannot execute the public receipt wrapper'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)','EXECUTE'),
  'authenticated callers can reach the guarded public receipt wrapper'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)','EXECUTE'),
  'only authenticated callers can reach the guarded private receipt implementation'
);
SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure),
  'public receipt wrapper is SECURITY INVOKER and relies on the guarded private implementation'
);

SELECT extensions.ok(
  to_regprocedure('public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)') IS NOT NULL
  AND to_regprocedure('private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)') IS NOT NULL,
  'stock adjustment RPC wrapper and private implementation exist'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure)
  AND position('auth.uid()' IN pg_get_functiondef('private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure)) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef('private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure)) > 0,
  'adjustment implementation is SECURITY DEFINER with an explicit signed-in admin/owner check'
);

SELECT extensions.ok(
  NOT has_function_privilege('anon','public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)','EXECUTE'),
  'anonymous callers cannot execute the public adjustment wrapper'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)','EXECUTE'),
  'authenticated callers can reach the guarded public adjustment wrapper'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)','EXECUTE'),
  'only authenticated callers can reach the guarded private adjustment implementation'
);
SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure),
  'public adjustment wrapper is SECURITY INVOKER and relies on the guarded private implementation'
);

SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.inventory'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.inventory_receipts'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.inventory_receipt_items'::regclass)
  AND (SELECT relrowsecurity FROM pg_class WHERE oid='public.inventory_stock_adjustments'::regclass),
  'inventory and physical stock ledger tables all have row-level security enabled'
);

SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.inventory','INSERT')
  AND NOT has_table_privilege('authenticated','public.inventory','UPDATE')
  AND NOT has_table_privilege('authenticated','public.inventory_movements','INSERT')
  AND NOT has_table_privilege('authenticated','public.inventory_movements','UPDATE'),
  'authenticated clients cannot directly write inventory counters or movement ledger rows'
);

SELECT extensions.ok(
  position('idempotency_key' IN pg_get_functiondef('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure)) > 0
  AND position('pg_advisory_xact_lock' IN pg_get_functiondef('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure)) > 0,
  'receipt processing is protected by actor-scoped idempotency and transaction locking'
);

SELECT extensions.ok(
  position('v_new_available<v_inventory.reserved_stock' IN pg_get_functiondef('private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure)) > 0
  AND position('inventory-adjustment:' IN pg_get_functiondef('private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure)) > 0,
  'stock adjustments cannot consume reserved units and use idempotency locking'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.inventory_movements'::regclass
      AND tgname='trg_inventory_movements_immutable'
      AND NOT tgisinternal
  ),
  'physical inventory movement ledger is immutable'
);

SELECT * FROM extensions.finish();
ROLLBACK;
