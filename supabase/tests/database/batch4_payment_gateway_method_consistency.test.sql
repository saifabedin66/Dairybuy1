-- Batch 4 (W2): COD/wallet gateway-method mismatches are rejected; other
-- gateways keep their captured method values.
BEGIN;
SELECT extensions.plan(5);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4200000-0000-4000-8000-000000000001','authenticated','authenticated',
   'batch4-payment@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('b4200000-0000-4000-8000-000000000002','b4200000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000001','home','Batch 4 Payment','9000000042',
  '42 Test Road','Kolkata','West Bengal','700042',true);

INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,idempotency_key,
  order_type,status,subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method)
VALUES
 ('b4200000-0000-4000-8000-000000000003','b4200000-0000-4000-8000-000000000001',
  'b4200000-0000-4000-8000-000000000002','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  'b4200000-aaaa-4aaa-8aaa-000000000001','one_time','confirmed',10000,0,10000,'pending','cod');

SELECT extensions.lives_ok(
  $$INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
    VALUES('b4200000-0000-4000-8000-000000000003',10000,'INR','cod','pending','cod')$$,
  'COD payment with matching COD method is accepted'
);

SELECT extensions.throws_ok(
  $$INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
    VALUES('b4200000-0000-4000-8000-000000000003',10000,'INR','cod','pending','upi')$$,
  '23514',NULL,
  'COD gateway with UPI method is rejected'
);

SELECT extensions.throws_ok(
  $$INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
    VALUES('b4200000-0000-4000-8000-000000000003',10000,'INR','wallet','pending','cod')$$,
  '23514',NULL,
  'wallet gateway with COD method is rejected'
);

SELECT extensions.lives_ok(
  $$INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
    VALUES('b4200000-0000-4000-8000-000000000003',10000,'INR','wallet','captured','wallet')$$,
  'wallet payment with matching wallet method is accepted'
);

SELECT extensions.lives_ok(
  $$INSERT INTO public.payments(order_id,amount_paise,currency,gateway,gateway_payment_id,status,method)
    VALUES('b4200000-0000-4000-8000-000000000003',10000,'INR','razorpay','pay_batch4_test','captured','upi')$$,
  'non-COD/wallet gateway keeps its captured method'
);

SELECT * FROM extensions.finish();
ROLLBACK;
