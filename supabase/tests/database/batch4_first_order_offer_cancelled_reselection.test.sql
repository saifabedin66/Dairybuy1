-- Batch 4 (D3): a customer whose only orders were cancelled/failed can
-- select the first-order offer again; a live order still blocks selection.
BEGIN;
SELECT extensions.plan(5);

UPDATE public.first_order_milk_offer_config SET is_enabled = true WHERE id = 1;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4210000-0000-4000-8000-000000000001','authenticated','authenticated',
   'batch4-offer-cancelled@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('b4210000-0000-4000-8000-000000000002','authenticated','authenticated',
   'batch4-offer-live@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('b4210000-0000-4000-8000-000000000003','authenticated','authenticated',
   'batch4-offer-failed@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('b4210000-0000-4000-8000-000000000011','b4210000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000001','home','Batch 4 Offer Cancelled','9000000043',
  '43 Test Road','Kolkata','West Bengal','700046',true),
 ('b4210000-0000-4000-8000-000000000012','b4210000-0000-4000-8000-000000000002',
  '00000000-0000-0000-0000-000000000001','home','Batch 4 Offer Live','9000000044',
  '44 Test Road','Kolkata','West Bengal','700046',true),
 ('b4210000-0000-4000-8000-000000000013','b4210000-0000-4000-8000-000000000003',
  '00000000-0000-0000-0000-000000000001','home','Batch 4 Offer Failed','9000000045',
  '45 Test Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,idempotency_key,
  order_type,status,subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method)
VALUES
 ('b4210000-0000-4000-8000-000000000021','b4210000-0000-4000-8000-000000000001',
  'b4210000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  'b4210000-aaaa-4aaa-8aaa-000000000001','one_time','cancelled',10000,0,10000,'pending','cod'),
 ('b4210000-0000-4000-8000-000000000022','b4210000-0000-4000-8000-000000000002',
  'b4210000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  'b4210000-aaaa-4aaa-8aaa-000000000002','one_time','confirmed',10000,0,10000,'pending','cod'),
 ('b4210000-0000-4000-8000-000000000023','b4210000-0000-4000-8000-000000000003',
  'b4210000-0000-4000-8000-000000000013','00000000-0000-0000-0000-000000000001',
  '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
  'b4210000-aaaa-4aaa-8aaa-000000000003','one_time','failed',10000,0,10000,'failed','cod');

SELECT extensions.ok(
  pg_get_functiondef('private.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)'::regprocedure)
    ILIKE '%status NOT IN (%cancelled%, %failed%)%',
  'selection guard excludes cancelled and failed orders'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub','b4210000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"b4210000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$SELECT public.set_first_order_milk_offer_selection('cow','healthy-haryana')$$,
  'customer with only a cancelled order can select the first-order offer'
);
RESET ROLE;

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.first_order_milk_offer_selections
    WHERE customer_id='b4210000-0000-4000-8000-000000000001'
  ),
  'cancelled-only customer selection is persisted'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub','b4210000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"b4210000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT public.set_first_order_milk_offer_selection('cow','healthy-haryana')$$,
  '23514',NULL,
  'customer with a live first order cannot select the first-order offer'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub','b4210000-0000-4000-8000-000000000003',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"b4210000-0000-4000-8000-000000000003","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$SELECT public.set_first_order_milk_offer_selection('cow','healthy-haryana')$$,
  'customer with only a failed order can select the first-order offer'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
