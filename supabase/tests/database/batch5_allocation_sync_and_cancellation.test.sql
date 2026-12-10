-- Batch 5: paused allocations stay scheduled (plan extends), customer-skipped
-- and failed allocations become refundable, and cancelling a prepaid
-- subscription cancels past undelivered allocations too.
BEGIN;
SELECT extensions.plan(5);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4500000-0000-4000-8000-000000000001','authenticated','authenticated',
   'batch5-alloc@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('b4500000-0000-4000-8000-000000000002','b4500000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000001','home','Batch 5 Alloc','9000000046',
  '46 Test Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions(
  id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
  plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
  subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,
  cod_activated_at,address_snapshot,delivery_slot_snapshot,billing_model
) VALUES(
  'b4500000-0000-4000-8000-000000000010','DBY-B5-A01','b4500000-0000-4000-8000-000000000001',
  'b4500000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011','30_day','active',
  (now() AT TIME ZONE 'Asia/Kolkata')::date-10,(now() AT TIME ZONE 'Asia/Kolkata')::date+19,
  (now() AT TIME ZONE 'Asia/Kolkata')::date+1,FALSE,
  100000,8000,92000,30,'b4500000-0000-4000-8000-000000000099',
  pg_catalog.now(),'{}'::jsonb,'{}'::jsonb,'prepaid_package_cod');

INSERT INTO public.subscription_items(
  subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
  price_per_delivery_paise,product_name_snapshot,variant_name_snapshot,
  vendor_name_snapshot,line_total_paise
) VALUES(
  'b4500000-0000-4000-8000-000000000010','milk-cow-500ml','healthy-haryana','cow',1,0.5,
  3200,'Cow Milk','500 ml','Healthy Haryana',96000);

INSERT INTO public.subscription_day_allocations
  (subscription_id,delivery_date,allocated_amount_paise,status)
VALUES
  ('b4500000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date-4,3067,'scheduled'),
  ('b4500000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date-3,3067,'scheduled'),
  ('b4500000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date-2,3067,'scheduled'),
  ('b4500000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date-1,3067,'scheduled'),
  ('b4500000-0000-4000-8000-000000000010',(now() AT TIME ZONE 'Asia/Kolkata')::date+3,3067,'scheduled');

INSERT INTO public.subscription_deliveries
  (id,subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,discount_paise,total_paise)
VALUES
  ('b4500000-0000-4000-8000-000000000021','b4500000-0000-4000-8000-000000000010',
   (now() AT TIME ZONE 'Asia/Kolkata')::date-3,'00000000-0000-0000-0000-000000000011','scheduled',100000,200,99800),
  ('b4500000-0000-4000-8000-000000000022','b4500000-0000-4000-8000-000000000010',
   (now() AT TIME ZONE 'Asia/Kolkata')::date-2,'00000000-0000-0000-0000-000000000011','scheduled',100000,200,99800),
  ('b4500000-0000-4000-8000-000000000023','b4500000-0000-4000-8000-000000000010',
   (now() AT TIME ZONE 'Asia/Kolkata')::date-1,'00000000-0000-0000-0000-000000000011','scheduled',100000,200,99800),
  ('b4500000-0000-4000-8000-000000000024','b4500000-0000-4000-8000-000000000010',
   (now() AT TIME ZONE 'Asia/Kolkata')::date+3,'00000000-0000-0000-0000-000000000011','scheduled',100000,200,99800);

UPDATE public.subscription_deliveries
SET status='skipped',delivery_notes='Subscription paused before dispatch'
WHERE id='b4500000-0000-4000-8000-000000000021';

SELECT extensions.is(
  (SELECT status FROM public.subscription_day_allocations
   WHERE subscription_id='b4500000-0000-4000-8000-000000000010'
     AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date-3),
  'scheduled',
  'paused delivery day allocation remains scheduled (plan extends, not refundable)'
);

UPDATE public.subscription_deliveries
SET status='skipped',delivery_notes='Customer skipped this delivery'
WHERE id='b4500000-0000-4000-8000-000000000022';

SELECT extensions.is(
  (SELECT status FROM public.subscription_day_allocations
   WHERE subscription_id='b4500000-0000-4000-8000-000000000010'
     AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date-2),
  'cancelled',
  'customer-skipped delivery day allocation becomes cancelled (refundable)'
);

UPDATE public.subscription_deliveries
SET status='failed'
WHERE id='b4500000-0000-4000-8000-000000000023';

SELECT extensions.is(
  (SELECT status FROM public.subscription_day_allocations
   WHERE subscription_id='b4500000-0000-4000-8000-000000000010'
     AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date-1),
  'cancelled',
  'failed delivery day allocation becomes cancelled (refundable)'
);

UPDATE public.subscriptions SET status='cancelled' WHERE id='b4500000-0000-4000-8000-000000000010';

SELECT extensions.is(
  (SELECT status FROM public.subscription_day_allocations
   WHERE subscription_id='b4500000-0000-4000-8000-000000000010'
     AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date-4),
  'cancelled',
  'past undelivered (missed) allocation is cancelled on subscription cancellation'
);

SELECT extensions.is(
  (SELECT status FROM public.subscription_day_allocations
   WHERE subscription_id='b4500000-0000-4000-8000-000000000010'
     AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date+3),
  'cancelled',
  'future allocation is cancelled on subscription cancellation'
);

SELECT * FROM extensions.finish();
ROLLBACK;
