-- Batch 5: recording the prepaid package cash captures the package payment
-- and live subscription orders, but must not mark cancelled/failed orders
-- as captured.
BEGIN;
SELECT extensions.plan(5);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4510000-0000-4000-8000-000000000001','authenticated','authenticated',
   'batch5-admin@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('b4510000-0000-4000-8000-000000000002','authenticated','authenticated',
   'batch5-collection@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='b4510000-0000-4000-8000-000000000001';

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('b4510000-0000-4000-8000-000000000003','b4510000-0000-4000-8000-000000000002',
  '00000000-0000-0000-0000-000000000001','home','Batch 5 Collection','9000000047',
  '47 Test Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions(
  id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
  plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
  subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,
  cod_activated_at,address_snapshot,delivery_slot_snapshot,billing_model
) VALUES(
  'b4510000-0000-4000-8000-000000000010','DBY-B5-C01','b4510000-0000-4000-8000-000000000002',
  'b4510000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','30_day','active',
  (now() AT TIME ZONE 'Asia/Kolkata')::date-5,(now() AT TIME ZONE 'Asia/Kolkata')::date+24,
  (now() AT TIME ZONE 'Asia/Kolkata')::date+1,FALSE,
  100000,8000,92000,30,'b4510000-0000-4000-8000-000000000099',
  pg_catalog.now(),'{"recipient_name":"Batch 5","phone":"9000000047","address_line1":"47 Test Road","city":"Kolkata","state":"West Bengal","pincode":"700046"}'::jsonb,'{"id":"00000000-0000-0000-0000-000000000011"}'::jsonb,'prepaid_package_cod');

INSERT INTO public.subscription_items(
  subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
  price_per_delivery_paise,product_name_snapshot,variant_name_snapshot,
  vendor_name_snapshot,line_total_paise
) VALUES(
  'b4510000-0000-4000-8000-000000000010','milk-cow-500ml','healthy-haryana','cow',1,0.5,
  3200,'Cow Milk','500 ml','Healthy Haryana',96000);

INSERT INTO public.payments(subscription_id,amount_paise,currency,gateway,status,method)
VALUES ('b4510000-0000-4000-8000-000000000010',92000,'INR','cod','pending','cod');

INSERT INTO public.subscription_day_allocations
  (subscription_id,delivery_date,allocated_amount_paise,status)
VALUES
  ('b4510000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date-2,3067,'delivered'),
  ('b4510000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date-1,3067,'cancelled'),
  ('b4510000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date,3067,'scheduled');

INSERT INTO public.subscription_deliveries
  (id,subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,discount_paise,total_paise)
VALUES
  ('b4510000-0000-4000-8000-000000000021','b4510000-0000-4000-8000-000000000010',
   (now() AT TIME ZONE 'Asia/Kolkata')::date-2,'00000000-0000-0000-0000-000000000011','delivered',100000,200,99800),
  ('b4510000-0000-4000-8000-000000000022','b4510000-0000-4000-8000-000000000010',
   (now() AT TIME ZONE 'Asia/Kolkata')::date-1,'00000000-0000-0000-0000-000000000011','skipped',100000,200,99800),
  ('b4510000-0000-4000-8000-000000000023','b4510000-0000-4000-8000-000000000010',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,'00000000-0000-0000-0000-000000000011','failed',100000,200,99800);

INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,order_type,status,
  subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,
  delivery_date,subscription_id,subscription_delivery_id,subscription_discount_paise)
VALUES
 ('b4510000-0000-4000-8000-000000000031','b4510000-0000-4000-8000-000000000002',
  'b4510000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','subscription','delivered',
  100000,0,99800,'pending','cod',
  (now() AT TIME ZONE 'Asia/Kolkata')::date-2,'b4510000-0000-4000-8000-000000000010',
  'b4510000-0000-4000-8000-000000000021',200),
 ('b4510000-0000-4000-8000-000000000032','b4510000-0000-4000-8000-000000000002',
  'b4510000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','subscription','cancelled',
  100000,0,99800,'pending','cod',
  (now() AT TIME ZONE 'Asia/Kolkata')::date-1,'b4510000-0000-4000-8000-000000000010',
  'b4510000-0000-4000-8000-000000000022',200),
 ('b4510000-0000-4000-8000-000000000033','b4510000-0000-4000-8000-000000000002',
  'b4510000-0000-4000-8000-000000000003','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','subscription','failed',
  100000,0,99800,'pending','cod',
  (now() AT TIME ZONE 'Asia/Kolkata')::date,'b4510000-0000-4000-8000-000000000010',
  'b4510000-0000-4000-8000-000000000023',200);

SELECT pg_catalog.set_config('request.jwt.claim.sub','b4510000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"b4510000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$SELECT * FROM public.record_primary_admin_subscription_package_collection(
    'b4510000-0000-4000-8000-000000000010','b4510000-0000-4000-8000-000000000050',NULL,NULL)$$,
  'Primary Admin records the prepaid package collection'
);
RESET ROLE;

SELECT extensions.is(
  (SELECT payment_status::text FROM public.orders WHERE id='b4510000-0000-4000-8000-000000000031'),
  'captured',
  'live delivered subscription order is marked captured'
);
SELECT extensions.is(
  (SELECT payment_status::text FROM public.orders WHERE id='b4510000-0000-4000-8000-000000000032'),
  'pending',
  'cancelled subscription order is not marked captured'
);
SELECT extensions.is(
  (SELECT payment_status::text FROM public.orders WHERE id='b4510000-0000-4000-8000-000000000033'),
  'pending',
  'failed subscription order is not marked captured'
);
SELECT extensions.is(
  (SELECT status::text FROM public.payments
   WHERE subscription_id='b4510000-0000-4000-8000-000000000010' AND order_id IS NULL),
  'captured',
  'package payment itself is captured by collection'
);

SELECT * FROM extensions.finish();
ROLLBACK;
