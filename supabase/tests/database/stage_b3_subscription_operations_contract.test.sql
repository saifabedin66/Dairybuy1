-- Stage B3 lifecycle, delivery generation and inventory security contract.
BEGIN;
SELECT extensions.plan(15);

SELECT extensions.ok(to_regprocedure('private.generate_subscription_deliveries(date)') IS NOT NULL,
  'service-role delivery generator exists');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='private.generate_subscription_deliveries(date)'::regprocedure),
  'delivery generator is SECURITY DEFINER');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.generate_subscription_deliveries(date)'::regprocedure),
  'delivery generator pins an empty search_path');
SELECT extensions.ok(has_function_privilege('service_role','private.generate_subscription_deliveries(date)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.generate_subscription_deliveries(date)','EXECUTE')
  AND NOT has_function_privilege('anon','private.generate_subscription_deliveries(date)','EXECUTE'),
  'only service_role can execute the private delivery generator');
SELECT extensions.ok(position('FOR UPDATE OF s SKIP LOCKED' IN pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure))>0,
  'delivery generator locks eligible subscriptions without worker contention');
SELECT extensions.ok(position('ON CONFLICT (subscription_id,delivery_date,delivery_slot_id) DO NOTHING' IN
  pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure))>0,
  'delivery generation is idempotent by subscription date and slot');
SELECT extensions.ok(position('payment_verified_at' IN pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure))>0
  AND position('cod_activated_at' IN pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure))>0,
  'generator checks separate prepaid and per-delivery COD activation markers');

SELECT extensions.ok(to_regprocedure('public.pause_subscription(uuid)') IS NOT NULL
  AND to_regprocedure('public.resume_subscription(uuid)') IS NOT NULL
  AND to_regprocedure('public.skip_subscription_delivery(uuid,date,text,uuid)') IS NOT NULL
  AND to_regprocedure('public.cancel_subscription(uuid,text)') IS NOT NULL,
  'customer lifecycle RPC wrappers exist');
SELECT extensions.ok(has_function_privilege('authenticated','public.pause_subscription(uuid)','EXECUTE')
  AND has_function_privilege('authenticated','public.resume_subscription(uuid)','EXECUTE')
  AND has_function_privilege('authenticated','public.skip_subscription_delivery(uuid,date,text,uuid)','EXECUTE')
  AND has_function_privilege('authenticated','public.cancel_subscription(uuid,text)','EXECUTE'),
  'authenticated customers can invoke lifecycle wrappers');
SELECT extensions.ok(NOT has_function_privilege('anon','public.pause_subscription(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.resume_subscription(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.skip_subscription_delivery(uuid,date,text,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.cancel_subscription(uuid,text)','EXECUTE'),
  'anonymous users cannot invoke lifecycle wrappers');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='private.pause_subscription(uuid)'::regprocedure)
  AND (SELECT prosecdef FROM pg_proc WHERE oid='private.resume_subscription(uuid)'::regprocedure)
  AND (SELECT prosecdef FROM pg_proc WHERE oid='private.skip_subscription_delivery(uuid,date,text,uuid)'::regprocedure)
  AND (SELECT prosecdef FROM pg_proc WHERE oid='private.cancel_subscription(uuid,text)'::regprocedure),
  'lifecycle implementations use SECURITY DEFINER');
SELECT extensions.ok(position('Asia/Kolkata' IN pg_get_functiondef('private.skip_subscription_delivery(uuid,date,text,uuid)'::regprocedure))>0
  AND position('cancellation_deadline_time' IN pg_get_functiondef('private.skip_subscription_delivery(uuid,date,text,uuid)'::regprocedure))>0,
  'skip cutoff uses Kolkata local time and configured slot deadline');
SELECT extensions.ok(to_regprocedure('public.audit_inventory_reservations()') IS NOT NULL
  AND has_function_privilege('authenticated','public.audit_inventory_reservations()','EXECUTE')
  AND NOT has_function_privilege('anon','public.audit_inventory_reservations()','EXECUTE'),
  'inventory reconciliation is available to authenticated roles, not anonymous');
SELECT extensions.ok(NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.audit_inventory_reservations()'::regprocedure)
  AND position('private.is_admin_or_owner' IN pg_get_functiondef('public.audit_inventory_reservations()'::regprocedure))>0
  AND has_table_privilege('authenticated','public.inventory','SELECT')
  AND has_table_privilege('authenticated','public.inventory_movements','SELECT')
  AND has_table_privilege('authenticated','public.orders','SELECT'),
  'inventory reconciliation is SECURITY INVOKER and enforces owner/admin authorization through RLS');

SELECT extensions.ok(
  position('public.inventory' IN pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure)) = 0
  AND position('public.inventory_movements' IN pg_get_functiondef('private.generate_subscription_deliveries(date)'::regprocedure)) = 0,
  'centrally supplied subscription milk never reserves or mutates physical non-milk inventory'
);

SELECT * FROM extensions.finish();
ROLLBACK;
