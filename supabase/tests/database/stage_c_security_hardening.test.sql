-- Stage C: security and FK-index regression coverage.
BEGIN;
SELECT extensions.plan(20);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM (VALUES
     ('private.has_staff_permission(public.staff_permission_enum)'),
     ('private.is_admin_or_owner()'),
     ('private.is_owner()'),
     ('private.is_staff()')
   ) AS expected(signature)
   WHERE NOT has_function_privilege('anon', expected.signature, 'EXECUTE')),
  4,
  'anonymous callers cannot execute private authorization helpers'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM (VALUES
     ('private.has_staff_permission(public.staff_permission_enum)'),
     ('private.is_admin_or_owner()'),
     ('private.is_owner()'),
     ('private.is_staff()')
   ) AS expected(signature)
   WHERE has_function_privilege('authenticated', expected.signature, 'EXECUTE')),
  4,
  'authenticated RLS evaluation retains access to private authorization helpers'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM pg_policies
   WHERE schemaname='public'
     AND tablename IN ('subscription_item_vendor_changes','subscription_lifecycle_events')
     AND qual ILIKE '%SELECT auth.uid()%'
     AND qual ILIKE '%SELECT private.is_admin_or_owner()%'
     AND qual ILIKE '%SELECT private.is_staff()%'),
  2,
  'subscription history policies evaluate auth and staff helpers through initplans'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM pg_class c
   JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public'
     AND c.relkind='i'
     AND c.relname IN (
       'idx_cod_collection_adjustments_created_by',
       'idx_cod_collections_rejected_by_manager_id',
       'idx_delivery_assignment_orders_assigned_by',
       'idx_delivery_cash_handover_adjustments_created_by',
       'idx_delivery_cash_handovers_delivery_slot_id',
       'idx_delivery_cash_handovers_reviewed_by',
       'idx_delivery_cash_handovers_submitted_by',
       'idx_inventory_receipt_items_product_variant_id',
       'idx_orders_subscription_id',
       'idx_subscription_item_vendor_changes_created_by',
       'idx_subscription_item_vendor_changes_new_vendor_id',
       'idx_subscription_item_vendor_changes_old_vendor_id',
       'idx_subscription_item_vendor_changes_subscription_id',
       'idx_subscription_lifecycle_events_actor_id',
       'idx_subscription_skip_records_created_by'
     )),
  15,
  'all advisor-reported foreign key indexes exist'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM pg_class c
   JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public'
     AND c.relname IN (
       'cod_collection_adjustments',
       'delivery_assignment_orders',
       'delivery_cash_handover_adjustments',
       'delivery_cash_handover_items',
       'delivery_cash_handovers',
       'payment_webhook_events'
     )
     AND c.relrowsecurity
     AND NOT EXISTS (
       SELECT 1 FROM pg_policies p
       WHERE p.schemaname='public' AND p.tablename=c.relname
     )),
  6,
  'sensitive backend-only tables retain deny-by-default RLS with no direct policies'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM pg_class c
   JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public'
     AND c.relname IN (
       'cod_collection_adjustments',
       'delivery_assignment_orders',
       'delivery_cash_handover_adjustments',
       'delivery_cash_handover_items',
       'delivery_cash_handovers',
       'payment_webhook_events'
     )
     AND NOT (
       has_table_privilege('anon',c.oid,'SELECT')
       OR has_table_privilege('anon',c.oid,'INSERT')
       OR has_table_privilege('anon',c.oid,'UPDATE')
       OR has_table_privilege('anon',c.oid,'DELETE')
       OR has_table_privilege('authenticated',c.oid,'SELECT')
       OR has_table_privilege('authenticated',c.oid,'INSERT')
       OR has_table_privilege('authenticated',c.oid,'UPDATE')
       OR has_table_privilege('authenticated',c.oid,'DELETE')
     )),
  6,
  'sensitive backend-only tables grant no direct anon or authenticated table access'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public'
     AND p.prosecdef
     AND has_function_privilege('authenticated',p.oid,'EXECUTE')),
  39,
  'all thirty-nine authenticated-callable public SECURITY DEFINER entry points remain present, including P8.1, P8.2, P2.1 service-area and P2.2 delivery-slot wrappers'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)'::regprocedure)
  AND has_function_privilege('authenticated','public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE')
  AND NOT has_function_privilege('anon','public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.quote_subscription_item_vendor_change(uuid,uuid,character varying,date)','EXECUTE'),
  'P8.1 repricing quote wrapper is authenticated-only with a pinned search path and inaccessible private implementation'
);

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.request_subscription_item_vendor_change_settlement(uuid,uuid,character varying,date,uuid)'::regprocedure)
  AND has_function_privilege('authenticated','public.request_subscription_item_vendor_change_settlement(uuid,uuid,character varying,date,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.request_subscription_item_vendor_change_settlement(uuid,uuid,character varying,date,uuid)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.request_subscription_item_vendor_change_settlement(uuid,uuid,character varying,date,uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.request_subscription_item_vendor_change_settlement(uuid,uuid,character varying,date,uuid)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)'::regprocedure)
  AND has_function_privilege('authenticated','public.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.review_subscription_vendor_change_collection(uuid,text)'::regprocedure)
  AND has_function_privilege('authenticated','public.review_subscription_vendor_change_collection(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.review_subscription_vendor_change_collection(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.review_subscription_vendor_change_collection(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.review_subscription_vendor_change_collection(uuid,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)'::regprocedure)
  AND has_function_privilege('authenticated','public.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.review_subscription_vendor_change_cash_handover(uuid,text,text)'::regprocedure)
  AND has_function_privilege('authenticated','public.review_subscription_vendor_change_cash_handover(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.review_subscription_vendor_change_cash_handover(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.review_subscription_vendor_change_cash_handover(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.review_subscription_vendor_change_cash_handover(uuid,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.review_subscription_vendor_change_settlement(uuid,text,text)'::regprocedure)
  AND has_function_privilege('authenticated','public.review_subscription_vendor_change_settlement(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.review_subscription_vendor_change_settlement(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.review_subscription_vendor_change_settlement(uuid,text,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.review_subscription_vendor_change_settlement(uuid,text,text)','EXECUTE')
  AND (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.cancel_subscription_vendor_change_settlement(uuid,text)'::regprocedure)
  AND has_function_privilege('authenticated','public.cancel_subscription_vendor_change_settlement(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.cancel_subscription_vendor_change_settlement(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.cancel_subscription_vendor_change_settlement(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.cancel_subscription_vendor_change_settlement(uuid,text)','EXECUTE'),
  'all P8.2 request, collection, handover, cancellation and wallet-review wrappers are authenticated-only with pinned search paths and private implementations inaccessible'
);


SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.is_primary_admin()'::regprocedure)
  AND NOT has_function_privilege('authenticated','private.is_primary_admin()','EXECUTE')
  AND pg_catalog.strpos(pg_catalog.lower(pg_catalog.pg_get_functiondef('private.is_primary_admin()'::regprocedure)),'dairybuy@gmail.com')>0,
  'P8.2 internal reviewer guard is pinned, inaccessible to clients and bound to the configured Primary Admin identity'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM pg_proc p
   JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='private'
     AND p.prosecdef
     AND has_function_privilege('authenticated',p.oid,'EXECUTE')
     AND p.prosrc ILIKE '%auth.uid()%'
     AND (p.prosrc ILIKE '%raise exception%' OR p.prosrc ILIKE '%42501%')),
  19,
  '19 authenticated-callable private guarded implementations remain; P7.7 customer profile and address implementations are callable only by authenticated users and retain their own Primary Admin guards'
);

SELECT extensions.ok(
  NOT has_schema_privilege('anon','private','USAGE')
  AND has_schema_privilege('authenticated','private','USAGE'),
  'private schema is not accessible to anon but remains available to authenticated guarded wrappers'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)'::regprocedure)
  AND has_function_privilege('authenticated','public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE'),
  'atomic one-time COD dispatch wrapper is authenticated-only with a pinned search path and private implementation'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure)
  AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
       WHERE oid='public.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure)
  AND has_function_privilege('authenticated','public.dispatch_subscription_delivery_as_primary_admin(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.dispatch_subscription_delivery_as_primary_admin(uuid)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.dispatch_subscription_delivery_as_primary_admin(uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.dispatch_subscription_delivery_as_primary_admin(uuid)','EXECUTE'),
  'atomic subscription dispatch wrapper is authenticated-only with a pinned search path and private implementation'
);

SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.assign_cod_order_to_primary_admin(uuid)'::regprocedure)
  AND has_function_privilege('authenticated','public.assign_cod_order_to_primary_admin(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.assign_cod_order_to_primary_admin(uuid)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.assign_cod_order_to_primary_admin(uuid)','EXECUTE')
  AND NOT COALESCE((
    SELECT bool_or(privilege_type='EXECUTE' AND grantee=0)
    FROM aclexplode((SELECT proacl FROM pg_proc WHERE oid='public.assign_cod_order_to_primary_admin(uuid)'::regprocedure))
  ),false),
  'Primary Admin COD assignment wrapper is SECURITY DEFINER and executable only by authenticated callers'
);

SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.audit_inventory_reservations()'::regprocedure)
  AND has_function_privilege('authenticated','public.audit_inventory_reservations()','EXECUTE')
  AND NOT has_function_privilege('anon','public.audit_inventory_reservations()','EXECUTE')
  AND has_table_privilege('authenticated','public.inventory','SELECT')
  AND has_table_privilege('authenticated','public.inventory_movements','SELECT')
  AND has_table_privilege('authenticated','public.orders','SELECT'),
  'inventory reservation audit is SECURITY INVOKER and its source tables remain protected by admin RLS'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','private.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE')
  AND (SELECT prosecdef FROM pg_proc WHERE oid='public.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure),
  'COD order RPC retains authenticated-only SECURITY DEFINER boundary with private implementation inaccessible'
);

SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc WHERE oid='public.set_customer_default_address(uuid)'::regprocedure)
  AND has_function_privilege('authenticated','public.set_customer_default_address(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.set_customer_default_address(uuid)','EXECUTE')
  AND has_table_privilege('authenticated','public.customer_addresses','SELECT')
  AND has_table_privilege('authenticated','public.customer_addresses','UPDATE')
  AND has_table_privilege('authenticated','public.profiles','SELECT')
  AND has_table_privilege('authenticated','public.profiles','UPDATE'),
  'default-address RPC is SECURITY INVOKER and relies on customer ownership RLS'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.cancel_customer_cod_order(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.cancel_customer_cod_order(uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.cancel_customer_cod_order(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','private.cancel_customer_cod_order(uuid)','EXECUTE')
  AND (SELECT prosecdef FROM pg_proc WHERE oid='public.cancel_customer_cod_order(uuid)'::regprocedure),
  'customer cancellation RPC retains authenticated-only SECURITY DEFINER boundary with private implementation inaccessible'
);

SELECT extensions.ok(
  has_function_privilege('authenticated','public.transition_one_time_cod_order(uuid,public.order_status_enum,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.transition_one_time_cod_order(uuid,public.order_status_enum,text)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.transition_one_time_cod_order(uuid,public.order_status_enum,text)','EXECUTE')
  AND NOT has_function_privilege('anon','private.transition_one_time_cod_order(uuid,public.order_status_enum,text)','EXECUTE')
  AND (SELECT prosecdef FROM pg_proc WHERE oid='public.transition_one_time_cod_order(uuid,public.order_status_enum,text)'::regprocedure),
  'owner/admin COD fulfillment RPC retains authenticated-only SECURITY DEFINER boundary with private implementation inaccessible'
);

SELECT * FROM extensions.finish();
ROLLBACK;
