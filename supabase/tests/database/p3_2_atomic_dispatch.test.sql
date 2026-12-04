-- P3.2 integration: atomic Primary Admin assignment + one-time COD dispatch.
BEGIN;
SELECT extensions.plan(30);

SELECT extensions.ok(
  to_regprocedure('public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)') IS NOT NULL,
  'atomic one-time dispatch RPC exists'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)'::regprocedure),
  'public dispatch entry point is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)'::regprocedure),
  'public dispatch entry point pins an empty search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('anon','public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE')
  AND NOT has_function_privilege('service_role','public.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE'),
  'only authenticated callers can reach the guarded dispatch wrapper'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.dispatch_one_time_cod_order_as_primary_admin(uuid,text)','EXECUTE'),
  'authenticated callers cannot bypass the private dispatch implementation'
);
SELECT extensions.ok(
  to_regprocedure('public.dispatch_subscription_delivery_as_primary_admin(uuid)') IS NOT NULL
  AND (SELECT prosecdef FROM pg_proc
       WHERE oid='public.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure),
  'atomic subscription dispatch wrapper exists with a definer boundary'
);

SELECT extensions.ok(
  (SELECT prosecdef AND proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure),
  'private subscription dispatch implementation is SECURITY DEFINER with empty search_path'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.dispatch_subscription_delivery_as_primary_admin(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.dispatch_subscription_delivery_as_primary_admin(uuid)','EXECUTE')
  AND NOT has_function_privilege('authenticated','private.dispatch_subscription_delivery_as_primary_admin(uuid)','EXECUTE'),
  'subscription dispatch has the same authenticated-only public/private boundary'
);
SELECT extensions.ok(
  position('private.assign_subscription_delivery' IN pg_get_functiondef('private.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure))>0
  AND position('private.start_subscription_delivery' IN pg_get_functiondef('private.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure))>0,
  'subscription dispatch assigns and starts through the existing state machines in one transaction'
);
SELECT extensions.ok(
  position('auth.uid()' IN pg_get_functiondef('private.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure))>0,
  'subscription assignment actor is derived from the authenticated database identity'
);
SELECT extensions.ok(
  position('Only scheduled subscription deliveries can be assigned' IN
    pg_get_functiondef('private.assign_subscription_delivery(uuid,uuid)'::regprocedure))>0
  AND position('Only scheduled or assigned deliveries can be dispatched' IN
    pg_get_functiondef('private.start_subscription_delivery(uuid)'::regprocedure))>0
  AND position('v_delivery.status=''scheduled''' IN
    pg_get_functiondef('private.start_subscription_delivery(uuid)'::regprocedure))>0
  AND position('Owner/admin prepared subscription delivery' IN
    pg_get_functiondef('private.start_subscription_delivery(uuid)'::regprocedure))>0,
  'subscription dispatch preserves scheduled-to-assigned-to-out-for-delivery state transitions'
);
SELECT extensions.ok(
  position('Only out-for-delivery subscriptions can be completed' IN pg_get_functiondef('private.complete_subscription_delivery(uuid)'::regprocedure))>0
  AND position('Only assigned or dispatched deliveries can be marked failed' IN pg_get_functiondef('private.fail_subscription_delivery(uuid,text)'::regprocedure))>0,
  'subscription completion and failure remain constrained to their valid states'
);
SELECT extensions.ok(
  position('payments' IN pg_get_functiondef('private.dispatch_subscription_delivery_as_primary_admin(uuid)'::regprocedure))=0,
  'subscription dispatch remains separate from payment capture and settlement'
);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('c3320000-0000-4000-8000-000000000001','authenticated','authenticated',
  'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
 ('c3320000-0000-4000-8000-000000000002','authenticated','authenticated',
  'p32-dispatch-customer@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

UPDATE public.user_roles SET role='admin' WHERE user_id='c3320000-0000-4000-8000-000000000001';

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('c3320000-0000-4000-8000-000000000010','c3320000-0000-4000-8000-000000000002',
  '00000000-0000-0000-0000-000000000001','home','P3.2 Dispatch Test','9000000032',
  'P3.2 test address','Kolkata','West Bengal','700046',true);

INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,order_type,status,
  subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,delivery_date)
VALUES
 ('c3320000-0000-4000-8000-000000000101','c3320000-0000-4000-8000-000000000002',
  'c3320000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','one_time','processing',
  10000,0,10000,'pending','cod',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1),
 ('c3320000-0000-4000-8000-000000000102','c3320000-0000-4000-8000-000000000002',
  'c3320000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','one_time','processing',
  12000,0,12000,'pending','cod',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1),
 ('c3320000-0000-4000-8000-000000000103','c3320000-0000-4000-8000-000000000002',
  'c3320000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','one_time','processing',
  14000,0,14000,'pending','cod',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1);

-- A customer must not be able to dispatch or create an assignment.
SELECT set_config('request.jwt.claim.sub','c3320000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c3320000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT * FROM public.dispatch_one_time_cod_order_as_primary_admin(
    'c3320000-0000-4000-8000-000000000101',NULL)$$,
  '42501', NULL, 'customer cannot dispatch a COD order'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.delivery_assignment_orders
   WHERE order_id='c3320000-0000-4000-8000-000000000101'),
  0, 'unauthorized dispatch leaves no assignment link'
);

-- The canonical Primary Admin performs the first dispatch.
SELECT set_config('request.jwt.claim.sub','c3320000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c3320000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT resulting_status::text FROM public.dispatch_one_time_cod_order_as_primary_admin(
    'c3320000-0000-4000-8000-000000000101',NULL)),
  'out_for_delivery', 'Primary Admin dispatches and assigns the first COD order atomically'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT da.staff_id FROM public.delivery_assignment_orders dao
   JOIN public.delivery_assignments da ON da.id=dao.delivery_assignment_id
   WHERE dao.order_id='c3320000-0000-4000-8000-000000000101'),
  'c3320000-0000-4000-8000-000000000001'::uuid,
  'assignment records the authenticated Primary Admin as operator'
);
SELECT extensions.is(
  (SELECT da.status FROM public.delivery_assignment_orders dao
   JOIN public.delivery_assignments da ON da.id=dao.delivery_assignment_id
   WHERE dao.order_id='c3320000-0000-4000-8000-000000000101'),
  'in_progress', 'dispatch moves the shared delivery run to in_progress'
);

-- A retry must replay the original assignment and status transition.
SET LOCAL ROLE authenticated;
SELECT extensions.ok(
  (SELECT was_already_applied AND assignment_was_replayed
   FROM public.dispatch_one_time_cod_order_as_primary_admin(
     'c3320000-0000-4000-8000-000000000101',NULL)),
  'same-order retry is an idempotent replay'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.delivery_assignment_orders
   WHERE order_id='c3320000-0000-4000-8000-000000000101'),
  1, 'same-order retry does not duplicate assignment links'
);

-- A second order with the same date, slot and area reuses the active run.
SET LOCAL ROLE authenticated;
SELECT extensions.ok(
  (SELECT delivery_assignment_id IS NOT NULL
   FROM public.dispatch_one_time_cod_order_as_primary_admin(
     'c3320000-0000-4000-8000-000000000102',NULL)),
  'the second eligible order is dispatched'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT delivery_assignment_id FROM public.delivery_assignment_orders
   WHERE order_id='c3320000-0000-4000-8000-000000000102'),
  (SELECT delivery_assignment_id FROM public.delivery_assignment_orders
   WHERE order_id='c3320000-0000-4000-8000-000000000101'),
  'orders in the same delivery group share one dispatch run'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.delivery_assignments
   WHERE staff_id='c3320000-0000-4000-8000-000000000001'
     AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date + 1
     AND delivery_slot_id='00000000-0000-0000-0000-000000000011'
     AND service_area_id='00000000-0000-0000-0000-000000000001'
     AND status='in_progress'),
  1, 'one active dispatch run exists for the date, slot and area'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.delivery_assignment_orders
   WHERE delivery_assignment_id=(SELECT delivery_assignment_id
     FROM public.delivery_assignment_orders
     WHERE order_id='c3320000-0000-4000-8000-000000000101')),
  2, 'the shared run contains both eligible orders'
);

-- Assignment happens before transition internally; a transition validation
-- error must roll the entire transaction back, including its new link.
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT * FROM public.dispatch_one_time_cod_order_as_primary_admin(
    'c3320000-0000-4000-8000-000000000103',repeat('x',501))$$,
  '22023', NULL, 'invalid transition note aborts the atomic dispatch'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.delivery_assignment_orders
   WHERE order_id='c3320000-0000-4000-8000-000000000103'),
  0, 'failed dispatch rolls back the assignment link'
);
SELECT extensions.is(
  (SELECT status::text FROM public.orders
   WHERE id='c3320000-0000-4000-8000-000000000103'),
  'processing', 'failed dispatch leaves the order status unchanged'
);

SELECT extensions.is(
  (SELECT payment_status::text FROM public.orders
   WHERE id IN ('c3320000-0000-4000-8000-000000000101',
                'c3320000-0000-4000-8000-000000000102')
   ORDER BY id LIMIT 1),
  'pending', 'dispatch does not capture or alter COD payment'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.order_status_history
   WHERE order_id IN ('c3320000-0000-4000-8000-000000000101',
                      'c3320000-0000-4000-8000-000000000102')
     AND to_status='out_for_delivery'
     AND changed_by='c3320000-0000-4000-8000-000000000001'),
  2, 'successful dispatches record authenticated actor in order history'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.audit_logs
   WHERE action='cod_order.delivery_assigned'
     AND new_values->>'staff_id'='c3320000-0000-4000-8000-000000000001'),
  2, 'each successful order assignment produces one audit record'
);

SELECT * FROM extensions.finish();
ROLLBACK;
