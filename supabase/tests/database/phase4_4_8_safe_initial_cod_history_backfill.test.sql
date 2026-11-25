-- Phase 4.4.8: safe initial COD order-history backfill regression.
BEGIN;
SELECT extensions.plan(15);

SELECT extensions.ok(
  to_regprocedure('private.backfill_initial_one_time_cod_order_history()') IS NOT NULL,
  'private safe backfill function exists'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='private.backfill_initial_one_time_cod_order_history()'::regprocedure),
  'backfill function is SECURITY DEFINER'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
   WHERE oid='private.backfill_initial_one_time_cod_order_history()'::regprocedure),
  'backfill function pins an empty search_path'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.backfill_initial_one_time_cod_order_history()','EXECUTE'),
  'authenticated role cannot execute the private backfill'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','private.backfill_initial_one_time_cod_order_history()','EXECUTE'),
  'anonymous role cannot execute the private backfill'
);

INSERT INTO auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('b1111111-1111-4111-8111-111111111111','authenticated','authenticated','phase448-customer@test.invalid','',now(), '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('b1111111-0000-4000-8000-000000000001','b1111111-1111-4111-8111-111111111111',
  '00000000-0000-0000-0000-000000000001','home','Phase 4.4.8 Test','9000000048',
  '48 Test Road','Kolkata','West Bengal','700046',true);

-- Three proven transactional COD orders: pending with the old synthetic event,
-- pending with no initial event, and a cash-collected/verified COD order. All
-- include the atomic checkout evidence.
INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,idempotency_key,
  order_type,status,subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method)
VALUES
 ('b1111111-0000-4000-8000-000000000002','b1111111-1111-4111-8111-111111111111',
  'b1111111-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  'b1111111-aaaa-4aaa-8aaa-000000000001','one_time','confirmed',10000,0,10000,'pending','cod'),
 ('b1111111-0000-4000-8000-000000000003','b1111111-1111-4111-8111-111111111111',
  'b1111111-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  'b1111111-aaaa-4aaa-8aaa-000000000002','one_time','confirmed',10000,0,10000,'pending','cod'),
 ('b1111111-0000-4000-8000-000000000006','b1111111-1111-4111-8111-111111111111',
  'b1111111-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  'b1111111-aaaa-4aaa-8aaa-000000000006','one_time','delivered',10000,0,10000,'captured','cod');

-- Ineligible legacy records: a draft and a failed checkout with no durable
-- item/payment/reservation evidence and no checkout idempotency key.
INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,idempotency_key,
  order_type,status,subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method)
VALUES
 ('b1111111-0000-4000-8000-000000000004','b1111111-1111-4111-8111-111111111111',
  'b1111111-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  NULL,'one_time','draft',10000,0,10000,'pending','cod'),
 ('b1111111-0000-4000-8000-000000000005','b1111111-1111-4111-8111-111111111111',
  'b1111111-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  NULL,'one_time','failed',10000,0,10000,'failed','cod');

INSERT INTO public.order_items
 (order_id,product_variant_id,quantity,unit_price_paise,total_price_paise)
VALUES
 ('b1111111-0000-4000-8000-000000000002','milk-cow-500ml',1,10000,10000),
 ('b1111111-0000-4000-8000-000000000003','milk-cow-500ml',1,10000,10000),
 ('b1111111-0000-4000-8000-000000000006','milk-cow-500ml',1,10000,10000);

INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
VALUES
 ('b1111111-0000-4000-8000-000000000002',10000,'INR','cod','pending','cod'),
 ('b1111111-0000-4000-8000-000000000003',10000,'INR','cod','pending','cod'),
 ('b1111111-0000-4000-8000-000000000006',10000,'INR','cod','captured','cod');

DO $inventory_fixture$
DECLARE v_inventory_id uuid;
BEGIN
  SELECT id INTO v_inventory_id FROM public.inventory
  WHERE product_variant_id='milk-cow-500ml'
    AND service_area_id='00000000-0000-0000-0000-000000000001'
  LIMIT 1;
  IF v_inventory_id IS NULL THEN
    RAISE EXCEPTION 'Expected seeded milk-cow-500ml inventory row is missing';
  END IF;
  INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
  VALUES
   (v_inventory_id,1,'order_reservation','b1111111-0000-4000-8000-000000000002','Phase 4.4.8 valid order evidence','b1111111-1111-4111-8111-111111111111'),
   (v_inventory_id,1,'order_reservation','b1111111-0000-4000-8000-000000000003','Phase 4.4.8 valid order evidence','b1111111-1111-4111-8111-111111111111'),
   (v_inventory_id,1,'order_reservation','b1111111-0000-4000-8000-000000000006','Phase 4.4.8 verified COD evidence','b1111111-1111-4111-8111-111111111111');
END;
$inventory_fixture$;

-- This order has been delivered and the COD collection independently verified.
-- Captured payment history must remain eligible for the original order event.
INSERT INTO public.cod_collections
 (order_id,collected_by_staff_id,amount_collected_paise,verified_by_manager_id,collected_at,verified_at,status)
VALUES
 ('b1111111-0000-4000-8000-000000000006',
  'b1111111-1111-4111-8111-111111111111',10000,
  'b1111111-1111-4111-8111-111111111111',
  '2026-11-19 10:30:00+00','2026-11-19 11:00:00+00','verified');

INSERT INTO public.order_status_history
 (order_id,from_status,to_status,changed_by,note,created_at)
VALUES
 ('b1111111-0000-4000-8000-000000000002',NULL,'pending_confirmation','b1111111-1111-4111-8111-111111111111',
  'Order placed (history backfill)', '2026-11-19 10:00:00+00'),
 ('b1111111-0000-4000-8000-000000000004',NULL,'pending_confirmation','b1111111-1111-4111-8111-111111111111',
  'Order placed (history backfill)', '2026-11-19 10:00:00+00'),
 ('b1111111-0000-4000-8000-000000000005',NULL,'pending_confirmation','b1111111-1111-4111-8111-111111111111',
  'Order placed (history backfill)', '2026-11-19 10:00:00+00'),
 ('b1111111-0000-4000-8000-000000000006',NULL,'pending_confirmation','b1111111-1111-4111-8111-111111111111',
  'Order placed (history backfill)', '2026-11-19 10:00:00+00');

SELECT extensions.ok(
  private.backfill_initial_one_time_cod_order_history() >= 5,
  'first reconciliation normalizes, removes and inserts expected initial events'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.order_status_history
   WHERE order_id='b1111111-0000-4000-8000-000000000002'
     AND from_status IS NULL AND to_status='pending_confirmation'
     AND note='Order placed'),
  1, 'verified synthetic event is normalized to customer-facing wording'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.order_status_history
   WHERE order_id='b1111111-0000-4000-8000-000000000003'
     AND from_status IS NULL AND to_status='pending_confirmation'
     AND note='Order placed'),
  1, 'verified order missing history receives one initial event'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.order_status_history
   WHERE order_id IN ('b1111111-0000-4000-8000-000000000004','b1111111-0000-4000-8000-000000000005')),
  0, 'draft and failed legacy records do not retain synthetic order history'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.order_status_history
   WHERE order_id='b1111111-0000-4000-8000-000000000006'
     AND from_status IS NULL AND to_status='pending_confirmation'
     AND note='Order placed'),
  1, 'verified cash-collected COD order keeps its initial customer history event'
);
SELECT extensions.is(
  (SELECT status::text FROM public.payments
   WHERE order_id='b1111111-0000-4000-8000-000000000006'),
  'captured', 'verified COD fixture retains its captured payment state'
);
SELECT extensions.is(
  (SELECT created_at FROM public.order_status_history
   WHERE order_id='b1111111-0000-4000-8000-000000000002'
     AND from_status IS NULL AND to_status='pending_confirmation'),
  '2026-11-19 10:00:00+00'::timestamptz,
  'normalizing a verified event preserves its original event timestamp'
);
SELECT extensions.is(
  private.backfill_initial_one_time_cod_order_history(),
  0, 'second reconciliation is a no-op'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.order_status_history
   WHERE order_id IN ('b1111111-0000-4000-8000-000000000002','b1111111-0000-4000-8000-000000000003','b1111111-0000-4000-8000-000000000006')
     AND from_status IS NULL AND to_status='pending_confirmation'),
  3, 'repeated reconciliation does not create duplicate initial events'
);
SELECT extensions.ok(
  NOT EXISTS (SELECT 1 FROM public.order_status_history
   WHERE note='Order placed (history backfill)'
     AND order_id IN ('b1111111-0000-4000-8000-000000000002',
                      'b1111111-0000-4000-8000-000000000004',
                      'b1111111-0000-4000-8000-000000000005',
                      'b1111111-0000-4000-8000-000000000006')),
  'the internal backfill note is absent from the test order timelines'
);

SELECT * FROM extensions.finish();
ROLLBACK;
