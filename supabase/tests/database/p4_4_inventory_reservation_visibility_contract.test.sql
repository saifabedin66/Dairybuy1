-- P4.4 contract for the read-only Primary Admin inventory reservation RPC.
BEGIN;
SELECT extensions.plan(13);

SELECT extensions.ok(
  to_regprocedure('public.get_admin_inventory_reservations(integer,integer,text,uuid)') IS NOT NULL,
  'bounded inventory reservation visibility RPC exists with the expected filter signature'
);

SELECT extensions.ok(COALESCE(
  (SELECT NOT p.prosecdef AND p.provolatile='s'
   FROM pg_proc p
   WHERE p.oid=to_regprocedure('public.get_admin_inventory_reservations(integer,integer,text,uuid)')),
  false),
  'reservation visibility RPC is stable and SECURITY INVOKER'
);

SELECT extensions.ok(COALESCE(
  (SELECT p.proconfig @> ARRAY['search_path=""']
   FROM pg_proc p
   WHERE p.oid=to_regprocedure('public.get_admin_inventory_reservations(integer,integer,text,uuid)')),
  false),
  'reservation visibility RPC pins an empty search_path'
);

SELECT extensions.ok(COALESCE(
  has_function_privilege('authenticated',to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'),'EXECUTE'),
  false),
  'authenticated callers can reach the guarded reservation visibility RPC'
);

SELECT extensions.ok(NOT COALESCE(
  has_function_privilege('anon',to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'),'EXECUTE'),
  false),
  'anonymous callers cannot execute the reservation visibility RPC'
);

SELECT extensions.ok(NOT COALESCE(
  has_function_privilege('service_role',to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'),'EXECUTE'),
  false),
  'service role has no unnecessary execute grant on the read-only Admin RPC'
);

SELECT extensions.ok(COALESCE(
  position('auth.uid()' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('private.is_admin_or_owner()' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0,
  false),
  'RPC checks the signed-in Primary Admin/owner at the database boundary'
);

SELECT extensions.ok(COALESCE(
  position('order_reservation' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('order_reservation_release' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('order_fulfilled' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0,
  false),
  'reservation balances are derived from reservation, release and fulfilment ledger movements'
);

SELECT extensions.ok(COALESCE(
  position('one_time' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('cod' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('pending_confirmation' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('out_for_delivery' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0,
  false),
  'RPC limits output to active one-time COD orders and excludes terminal states'
);

SELECT extensions.ok(COALESCE(
  position('grocery_dairy' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('active_reserved_units>0' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0,
  false),
  'only positive outstanding reservations for physical non-milk grocery SKUs are returned'
);

SELECT extensions.ok(COALESCE(
  position('p_limit' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('p_offset' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('p_status' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('p_service_area_id' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0,
  false),
  'RPC has bounded pagination plus order-status and service-area filters'
);

SELECT extensions.ok(COALESCE(
  position('ORDER BY' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('order_number' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('inventory_id' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0,
  false),
  'paginated reservations use stable order-number and inventory ordering'
);

SELECT extensions.ok(COALESCE(
  position('product_name_snapshot' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('variant_name_snapshot' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) > 0
  AND position('customer_id' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) = 0
  AND position('phone' IN pg_get_functiondef(to_regprocedure(
    'public.get_admin_inventory_reservations(integer,integer,text,uuid)'))) = 0,
  false),
  'display labels use order snapshots and RPC source does not fetch customer PII'
);

SELECT * FROM extensions.finish();
ROLLBACK;
