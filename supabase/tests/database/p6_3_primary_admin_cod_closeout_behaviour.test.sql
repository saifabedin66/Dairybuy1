-- P6.3 behavior: reconcile authoritative delivered one-time COD records.
BEGIN;
SELECT extensions.plan(14);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('d3111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('d3222222-2222-4222-8222-222222222222','authenticated','authenticated',
   'p6-3-closeout-customer@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='d3111111-1111-4111-8111-111111111111';

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('d3222222-0000-4000-8000-000000000001','d3222222-2222-4222-8222-222222222222',
   '00000000-0000-0000-0000-000000000001','home','P6.3 closeout test','9000000033',
   'P6.3 closeout test address','Kolkata','West Bengal','700046',true);

INSERT INTO public.orders
  (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,idempotency_key,
   order_type,status,subtotal_paise,delivery_fee_paise,total_paise,wallet_applied_paise,payment_status,payment_method)
VALUES
  ('d3222222-0000-4000-8000-000000000002','d3222222-2222-4222-8222-222222222222',
   'd3222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   'd3222222-aaaa-4aaa-8aaa-000000000002','one_time','delivered',10000,0,10000,0,'pending','cod'),
  ('d3222222-0000-4000-8000-000000000003','d3222222-2222-4222-8222-222222222222',
   'd3222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   'd3222222-aaaa-4aaa-8aaa-000000000003','one_time','delivered',12000,0,12000,0,'pending','cod'),
  ('d3222222-0000-4000-8000-000000000004','d3222222-2222-4222-8222-222222222222',
   'd3222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   'd3222222-aaaa-4aaa-8aaa-000000000004','one_time','delivered',8000,0,8000,0,'pending','cod'),
  ('d3222222-0000-4000-8000-000000000005','d3222222-2222-4222-8222-222222222222',
   'd3222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   'd3222222-aaaa-4aaa-8aaa-000000000005','one_time','delivered',8000,0,0,8000,'captured','cod');

INSERT INTO public.order_items
  (order_id,product_variant_id,quantity,unit_price_paise,total_price_paise)
VALUES
  ('d3222222-0000-4000-8000-000000000002','milk-cow-500ml',1,10000,10000),
  ('d3222222-0000-4000-8000-000000000003','milk-cow-500ml',1,12000,12000),
  ('d3222222-0000-4000-8000-000000000004','milk-cow-500ml',1,8000,8000),
  ('d3222222-0000-4000-8000-000000000005','milk-cow-500ml',1,8000,8000);

INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
VALUES
  ('d3222222-0000-4000-8000-000000000002',10000,'INR','cod','pending','cod'),
  ('d3222222-0000-4000-8000-000000000003',12000,'INR','cod','pending','cod'),
  ('d3222222-0000-4000-8000-000000000004',8000,'INR','cod','pending','cod'),
  ('d3222222-0000-4000-8000-000000000005',8000,'INR','wallet','captured','wallet');

SELECT set_config('request.jwt.claim.sub','d3111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d3111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT was_replayed FROM public.record_primary_admin_cod_collection(
    'd3222222-0000-4000-8000-000000000002',NULL,'P6.3 verified collection')),
  false,
  'Primary Admin records first exact collection for order one'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.record_primary_admin_cod_collection(
    'd3222222-0000-4000-8000-000000000003',NULL,'P6.3 unverified collection')),
  false,
  'Primary Admin records first exact collection for order two'
);
SELECT extensions.is(
  (SELECT payment_status::text FROM public.review_cod_cash_collection(
    'd3222222-0000-4000-8000-000000000002','verify','P6.3 exact cash verified')),
  'captured',
  'one collection is verified through the established payment boundary'
);

SELECT extensions.is(
  (SELECT count(*)::bigint FROM public.orders
   WHERE id='d3222222-0000-4000-8000-000000000005' AND total_paise=0
     AND wallet_applied_paise=8000 AND payment_status='captured'),
  1::bigint,
  'fixture represents a delivered order fully settled by wallet with zero COD payable'
);

SELECT extensions.is(
  (SELECT delivered_order_count FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  3::bigint,
  'closeout counts all delivered one-time COD orders, including unrecorded orders'
);
SELECT extensions.is(
  (SELECT expected_total_paise FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  30000::bigint,
  'expected total is summed from persisted order totals'
);
SELECT extensions.is(
  (SELECT recorded_total_paise FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  22000::bigint,
  'recorded cash total includes collected and verified ledger rows'
);
SELECT extensions.is(
  (SELECT verified_total_paise FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  10000::bigint,
  'verified cash total includes only verified collections'
);
SELECT extensions.is(
  (SELECT unverified_recorded_total_paise FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  12000::bigint,
  'collected but unverified cash is reported separately from captured payments'
);
SELECT extensions.is(
  (SELECT collection_unrecorded_count FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  1::bigint,
  'unrecorded delivered COD order count remains visible'
);
SELECT extensions.is(
  (SELECT unrecorded_expected_total_paise FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  8000::bigint,
  'unrecorded expected value is not mistaken for collected cash'
);
SELECT extensions.is(
  (SELECT absolute_collection_variance_paise FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000001',NULL)),
  0::bigint,
  'absolute collection variance is zero for exact recorded amounts'
);
SELECT extensions.is(
  (SELECT count(*)::bigint FROM public.get_admin_cod_closeout_summary(
    ((now() AT TIME ZONE 'Asia/Kolkata')::date - 1),
    ((now() AT TIME ZONE 'Asia/Kolkata')::date - 1),
    '00000000-0000-0000-0000-000000000001',NULL)),
  0::bigint,
  'date filters exclude COD orders outside the requested business date'
);

SELECT set_config('request.jwt.claim.sub','d3222222-2222-4222-8222-222222222222',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d3222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.get_admin_cod_closeout_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)$$,
  '42501',
  'Only Primary Admin can view COD closeout summaries',
  'ordinary customer cannot read the Primary Admin closeout summary'
);

RESET ROLE;
SELECT * FROM extensions.finish();
ROLLBACK;
