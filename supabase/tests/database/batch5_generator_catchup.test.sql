-- Batch 5: scheduler catches up an overdue subscription by generating for
-- today and advancing next_delivery_date, instead of stalling forever.
BEGIN;
SELECT extensions.plan(2);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4520000-0000-4000-8000-000000000001','authenticated','authenticated',
   'batch5-catchup@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('b4520000-0000-4000-8000-000000000002','b4520000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000001','home','Batch 5 Catchup','9000000048',
  '48 Test Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions(
  id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
  plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
  subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,
  cod_activated_at,address_snapshot,delivery_slot_snapshot,billing_model
) VALUES(
  'b4520000-0000-4000-8000-000000000010','DBY-B5-G01','b4520000-0000-4000-8000-000000000001',
  'b4520000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','30_day','active',
  (now() AT TIME ZONE 'Asia/Kolkata')::date-2,(now() AT TIME ZONE 'Asia/Kolkata')::date+27,
  (now() AT TIME ZONE 'Asia/Kolkata')::date-2,FALSE,
  100000,6000,94000,30,'b4520000-0000-4000-8000-000000000099',
  pg_catalog.now(),'{"recipient_name":"Batch 5","phone":"9000000047","address_line1":"47 Test Road","city":"Kolkata","state":"West Bengal","pincode":"700046"}'::jsonb,'{"id":"00000000-0000-0000-0000-000000000011"}'::jsonb,'legacy_per_delivery');

INSERT INTO public.subscription_items(
  subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
  price_per_delivery_paise,product_name_snapshot,variant_name_snapshot,
  vendor_name_snapshot,line_total_paise
) VALUES(
  'b4520000-0000-4000-8000-000000000010','milk-cow-500ml','healthy-haryana','cow',1,0.5,
  100000,'Cow Milk','500 ml','Healthy Haryana',3000000);

INSERT INTO public.payments(subscription_id,amount_paise,currency,gateway,status,method)
VALUES ('b4520000-0000-4000-8000-000000000010',94000,'INR','cod','pending','cod');

SELECT pg_catalog.set_config('request.jwt.claim.role','service_role',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"role":"service_role"}',true);
SELECT * FROM public.generate_subscription_deliveries((now() AT TIME ZONE 'Asia/Kolkata')::date);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.subscription_deliveries
    WHERE subscription_id='b4520000-0000-4000-8000-000000000010'
      AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date
      AND status='scheduled'
  ),
  'overdue subscription generates a delivery for today'
);

SELECT extensions.is(
  (SELECT next_delivery_date FROM public.subscriptions
   WHERE id='b4520000-0000-4000-8000-000000000010'),
  (now() AT TIME ZONE 'Asia/Kolkata')::date+1,
  'catch-up generation advances next_delivery_date to tomorrow'
);

SELECT * FROM extensions.finish();
ROLLBACK;
