-- P8.2 behavior regression: settlement request, exact collection, cash handover,
-- Primary Admin wallet approval, zero-delta activation, disputes and customer isolation.
BEGIN;
SELECT extensions.plan(27);

CREATE TEMP TABLE p8_settlement_dates ON COMMIT DROP AS
SELECT
  (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date AS today,
  (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1 AS tomorrow,
  (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 10 AS negative_start,
  (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 20 AS zero_start,
  (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date AS disputed_start;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('a8200000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p8-settlement-customer@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Settlement Customer"}'::jsonb),
  ('a8200000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p8-settlement-other@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Settlement Other"}'::jsonb),
  ('a8200000-0000-4000-8000-000000000003','authenticated','authenticated',
   'p8-settlement-staff@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Settlement Staff"}'::jsonb),
  ('a8200000-0000-4000-8000-000000000004','authenticated','authenticated',
   'dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Settlement Admin"}'::jsonb),
  ('a8200000-0000-4000-8000-000000000005','authenticated','authenticated',
   'other-admin@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Nonprimary Admin"}'::jsonb);

DROP INDEX IF EXISTS public.user_roles_single_admin_idx;

UPDATE public.user_roles SET role='operations_staff'::public.user_role_enum
WHERE user_id='a8200000-0000-4000-8000-000000000003';
UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='a8200000-0000-4000-8000-000000000004';
UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='a8200000-0000-4000-8000-000000000005';

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('a8200000-0000-4000-8000-000000000010','a8200000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P8 Settlement Customer','9000000820',
   'P8 Settlement Test Road','Kolkata','West Bengal','700046',true),
  ('a8200000-0000-4000-8000-000000000011','a8200000-0000-4000-8000-000000000002',
   '00000000-0000-0000-0000-000000000001','home','P8 Settlement Other','9000000821',
   'P8 Settlement Other Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.categories(id,name,slug,description,display_order,is_active)
VALUES('p8-settlement-category','P8 Settlement Milk','p8-settlement-milk','P8 settlement test category',901,true);

INSERT INTO public.products(id,category_id,name,slug,product_type,requires_vendor_selection,is_active)
VALUES('p8-settlement-milk','p8-settlement-category','P8 Settlement Cow Milk',
       'p8-settlement-cow-milk','standard_milk',true,true);

INSERT INTO public.product_variants
  (id,product_id,variant_name,brand,pack_size,pack_unit,unit_quantity,final_price_paise,is_orderable)
VALUES
  ('p8-settlement-milk-500ml','p8-settlement-milk','P8 Settlement 500 ml','P8 Settlement','500 ml','ml',0.5,4600,true),
  ('p8-settlement-milk-1l','p8-settlement-milk','P8 Settlement 1 L','P8 Settlement','1 L','l',1,9200,true);

INSERT INTO public.vendors(id,name,code,vendor_type,is_approved,ordering_enabled)
VALUES
  ('p8-settlement-old','P8 Settlement Old Vendor','P8SOLD','milk_vendor',true,true),
  ('p8-settlement-high','P8 Settlement Higher Vendor','P8SHIGH','milk_vendor',true,true),
  ('p8-settlement-low','P8 Settlement Lower Vendor','P8SLOW','milk_vendor',true,true),
  ('p8-settlement-zero','P8 Settlement Zero Delta Vendor','P8SZERO','milk_vendor',true,true),
  ('p8-settlement-bypass','P8 Settlement Legacy RPC Bypass Vendor','P8SBYP','milk_vendor',true,true);

INSERT INTO public.vendor_products(vendor_id,product_id,milk_type,is_active)
VALUES
  ('p8-settlement-high','p8-settlement-milk','cow',true),
  ('p8-settlement-low','p8-settlement-milk','cow',true),
  ('p8-settlement-zero','p8-settlement-milk','cow',true),
  ('p8-settlement-bypass','p8-settlement-milk','cow',true);

INSERT INTO public.vendor_prices
  (vendor_id,product_variant_id,milk_type,price_per_delivery_paise,delivery_fee_paise,
   total_customer_delivery_paise,effective_from,effective_to,is_current)
VALUES
  ('p8-settlement-high','p8-settlement-milk-500ml','cow',4600,1200,5800,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-settlement-high','p8-settlement-milk-1l','cow',9200,1200,10400,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-settlement-low','p8-settlement-milk-500ml','cow',3900,900,4800,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-settlement-low','p8-settlement-milk-1l','cow',7800,900,8700,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-settlement-zero','p8-settlement-milk-500ml','cow',4500,0,4500,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-settlement-zero','p8-settlement-milk-1l','cow',9000,0,9000,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-settlement-bypass','p8-settlement-milk-500ml','cow',3450,900,4350,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-settlement-bypass','p8-settlement-milk-1l','cow',6900,900,7800,pg_catalog.now()-interval '1 day',NULL,true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   payment_verified_at,cod_activated_at,billing_model,address_snapshot)
VALUES
  ('a8200000-0000-4000-8000-000000000020','P8-SETTLEMENT-HIGH',
   'a8200000-0000-4000-8000-000000000001','a8200000-0000-4000-8000-000000000010',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',(SELECT today FROM p8_settlement_dates),
   (SELECT today FROM p8_settlement_dates)+6,
   (SELECT today FROM p8_settlement_dates),false,54600,0,60900,6300,7,
   'a8200000-0000-4000-8000-000000000030',NULL,pg_catalog.now(),'prepaid_package_cod',
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a WHERE a.id='a8200000-0000-4000-8000-000000000010')),
  ('a8200000-0000-4000-8000-000000000021','P8-SETTLEMENT-LOW',
   'a8200000-0000-4000-8000-000000000001','a8200000-0000-4000-8000-000000000010',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',(SELECT negative_start FROM p8_settlement_dates),
   (SELECT negative_start FROM p8_settlement_dates)+6,
   (SELECT negative_start FROM p8_settlement_dates),false,64400,0,72800,8400,7,
   'a8200000-0000-4000-8000-000000000031',NULL,pg_catalog.now(),'prepaid_package_cod',
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a WHERE a.id='a8200000-0000-4000-8000-000000000010')),
  ('a8200000-0000-4000-8000-000000000022','P8-SETTLEMENT-ZERO',
   'a8200000-0000-4000-8000-000000000001','a8200000-0000-4000-8000-000000000010',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',(SELECT zero_start FROM p8_settlement_dates),
   (SELECT zero_start FROM p8_settlement_dates)+6,
   (SELECT zero_start FROM p8_settlement_dates),false,54600,0,63000,8400,7,
   'a8200000-0000-4000-8000-000000000032',NULL,pg_catalog.now(),'prepaid_package_cod',
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a WHERE a.id='a8200000-0000-4000-8000-000000000010')),
  ('a8200000-0000-4000-8000-000000000023','P8-SETTLEMENT-DISPUTED',
   'a8200000-0000-4000-8000-000000000001','a8200000-0000-4000-8000-000000000010',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',(SELECT disputed_start FROM p8_settlement_dates),
   (SELECT disputed_start FROM p8_settlement_dates)+6,
   (SELECT disputed_start FROM p8_settlement_dates),false,54600,0,60900,6300,7,
   'a8200000-0000-4000-8000-000000000033',NULL,pg_catalog.now(),'prepaid_package_cod',
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a WHERE a.id='a8200000-0000-4000-8000-000000000010'));

INSERT INTO public.subscription_items
  (id,subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
   price_per_delivery_paise,delivery_fee_per_delivery_paise,
   product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
VALUES
  ('a8200000-0000-4000-8000-000000000040','a8200000-0000-4000-8000-000000000020',
   'p8-settlement-milk-1l','p8-settlement-old','cow',1,1,7800,900,
   'P8 Settlement Milk','P8 Settlement 1 L','P8 Settlement Old Vendor',54600),
  ('a8200000-0000-4000-8000-000000000041','a8200000-0000-4000-8000-000000000021',
   'p8-settlement-milk-1l','p8-settlement-old','cow',1,1,9200,1200,
   'P8 Settlement Milk','P8 Settlement 1 L','P8 Settlement Old Vendor',64400),
  ('a8200000-0000-4000-8000-000000000042','a8200000-0000-4000-8000-000000000022',
   'p8-settlement-milk-1l','p8-settlement-old','cow',1,1,7800,1200,
   'P8 Settlement Milk','P8 Settlement 1 L','P8 Settlement Old Vendor',54600),
  ('a8200000-0000-4000-8000-000000000043','a8200000-0000-4000-8000-000000000023',
   'p8-settlement-milk-1l','p8-settlement-old','cow',1,1,7800,900,
   'P8 Settlement Milk','P8 Settlement 1 L','P8 Settlement Old Vendor',54600);

INSERT INTO public.subscription_day_allocations(subscription_id,delivery_date,allocated_amount_paise,status)
SELECT s.id,d.day_date,
       CASE s.id
         WHEN 'a8200000-0000-4000-8000-000000000020'::uuid THEN 8700
         WHEN 'a8200000-0000-4000-8000-000000000021'::uuid THEN 10400
         WHEN 'a8200000-0000-4000-8000-000000000022'::uuid THEN 9000
         ELSE 8700
       END,'scheduled'
FROM (
  SELECT 'a8200000-0000-4000-8000-000000000020'::uuid AS id,(SELECT today FROM p8_settlement_dates) AS start_date
  UNION ALL SELECT 'a8200000-0000-4000-8000-000000000021'::uuid,(SELECT negative_start FROM p8_settlement_dates)
  UNION ALL SELECT 'a8200000-0000-4000-8000-000000000022'::uuid,(SELECT zero_start FROM p8_settlement_dates)
  UNION ALL SELECT 'a8200000-0000-4000-8000-000000000023'::uuid,(SELECT disputed_start FROM p8_settlement_dates)
) s
CROSS JOIN LATERAL generate_series(0,6) AS g(day_no)
CROSS JOIN LATERAL (SELECT s.start_date+g.day_no AS day_date) d;

CREATE TEMP TABLE p8_positive_result (
  settlement_id uuid,vendor_change_id uuid,subscription_id uuid,subscription_item_id uuid,
  settlement_direction text,status text,amount_paise bigint,eligible_delivery_count integer,
  collection_delivery_date date,effective_from date,was_replayed boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p8_positive_replay (LIKE p8_positive_result) ON COMMIT DROP;
CREATE TEMP TABLE p8_collection_context(collection_id uuid,idempotency_key uuid) ON COMMIT DROP;
CREATE TEMP TABLE p8_collection_result(
  collection_id uuid,settlement_id uuid,collection_status text,vendor_change_id uuid,was_replayed boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p8_collection_replay(LIKE p8_collection_result) ON COMMIT DROP;
CREATE TEMP TABLE p8_handover_result(
  handover_id uuid,handover_number text,expected_amount_paise bigint,received_amount_paise bigint,
  handover_status text,was_replayed boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p8_handover_replay(LIKE p8_handover_result) ON COMMIT DROP;
CREATE TEMP TABLE p8_handover_review(handover_id uuid,handover_status text,was_replayed boolean) ON COMMIT DROP;
CREATE TEMP TABLE p8_negative_result (LIKE p8_positive_result) ON COMMIT DROP;
CREATE TEMP TABLE p8_wallet_review(
  settlement_id uuid,settlement_status text,wallet_transaction_id uuid,vendor_change_id uuid,
  amount_paise bigint,was_replayed boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p8_wallet_review_replay(LIKE p8_wallet_review) ON COMMIT DROP;
CREATE TEMP TABLE p8_zero_result (LIKE p8_positive_result) ON COMMIT DROP;
CREATE TEMP TABLE p8_disputed_result (LIKE p8_positive_result) ON COMMIT DROP;
CREATE TEMP TABLE p8_cancel_result (LIKE p8_positive_result) ON COMMIT DROP;
CREATE TEMP TABLE p8_cancel_review(settlement_id uuid,status text,was_replayed boolean) ON COMMIT DROP;
CREATE TEMP TABLE p8_cancel_replay(LIKE p8_cancel_review) ON COMMIT DROP;
CREATE TEMP TABLE p8_disputed_collection_context(collection_id uuid,idempotency_key uuid) ON COMMIT DROP;
CREATE TEMP TABLE p8_disputed_collection_result(
  collection_id uuid,settlement_id uuid,collection_status text,vendor_change_id uuid,was_replayed boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p8_disputed_review(
  collection_id uuid,settlement_id uuid,collection_status text,was_replayed boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p8_customer_visibility(
  settlement_rows integer,collection_rows integer
) ON COMMIT DROP;
GRANT INSERT,SELECT ON
  p8_positive_result,p8_positive_replay,p8_collection_context,p8_collection_result,
  p8_handover_result,p8_handover_replay,p8_collection_replay,p8_handover_review,
  p8_negative_result,p8_wallet_review,p8_wallet_review_replay,p8_zero_result,p8_disputed_result,p8_disputed_collection_context,
  p8_disputed_collection_result,p8_disputed_review,p8_settlement_dates,p8_customer_visibility,
  p8_cancel_result,p8_cancel_review,p8_cancel_replay
TO authenticated;

-- Customer requests the higher-price change. First eligible delivery is today;
-- the replacement vendor starts from tomorrow after cash is confirmed.
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.throws_ok(
  $$SELECT * FROM public.change_subscription_item_vendor(
    'a8200000-0000-4000-8000-000000000020',
    'a8200000-0000-4000-8000-000000000040',
    'p8-settlement-bypass',
    (SELECT tomorrow FROM p8_settlement_dates),
    'a8200000-0000-4000-8000-000000000055'
  )$$,
  '23514',
  'A non-zero, stale or incomplete vendor price snapshot requires the settlement ledger',
  'legacy same-price RPC cannot bypass the authoritative basket-fee settlement calculation'
);

INSERT INTO p8_positive_result
SELECT * FROM public.request_subscription_item_vendor_change_settlement(
  'a8200000-0000-4000-8000-000000000020',
  'a8200000-0000-4000-8000-000000000040',
  'p8-settlement-high',
  (SELECT tomorrow FROM p8_settlement_dates),
  'a8200000-0000-4000-8000-000000000050'
);
INSERT INTO p8_positive_replay
SELECT * FROM public.request_subscription_item_vendor_change_settlement(
  'a8200000-0000-4000-8000-000000000020',
  'a8200000-0000-4000-8000-000000000040',
  'p8-settlement-high',
  (SELECT tomorrow FROM p8_settlement_dates),
  'a8200000-0000-4000-8000-000000000050'
);

RESET ROLE;

INSERT INTO p8_collection_context
SELECT c.id,c.idempotency_key
FROM public.subscription_vendor_change_collections c
WHERE c.settlement_id=(SELECT settlement_id FROM p8_positive_result);

INSERT INTO public.subscription_deliveries
  (id,subscription_id,delivery_date,delivery_slot_id,status,assigned_staff_id,delivered_at)
VALUES
  ('a8200000-0000-4000-8000-000000000060',
   'a8200000-0000-4000-8000-000000000020',
   (SELECT today FROM p8_settlement_dates),
   '00000000-0000-0000-0000-000000000011',
   'delivered','a8200000-0000-4000-8000-000000000004',pg_catalog.now());

-- Assigned delivery staff records the exact amount after delivery.
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000004',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000004","role":"authenticated","email":"dairybuy@gmail.com"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_collection_result
SELECT * FROM public.record_subscription_vendor_change_collection(
  (SELECT collection_id FROM p8_collection_context),
  'a8200000-0000-4000-8000-000000000060',
  10200,
  (SELECT idempotency_key FROM p8_collection_context),
  'P8-SETTLEMENT-RECEIPT',
  'Exact surcharge collected with assigned delivery'
);
INSERT INTO p8_collection_replay
SELECT * FROM public.record_subscription_vendor_change_collection(
  (SELECT collection_id FROM p8_collection_context),
  'a8200000-0000-4000-8000-000000000060',
  10200,
  (SELECT idempotency_key FROM p8_collection_context),
  'P8-SETTLEMENT-RECEIPT',
  'Exact surcharge collected with assigned delivery'
);

INSERT INTO p8_handover_result
SELECT * FROM public.submit_subscription_vendor_change_cash_handover(
  ARRAY[(SELECT collection_id FROM p8_collection_context)],
  10200,
  'a8200000-0000-4000-8000-000000000061'
);
INSERT INTO p8_handover_replay
SELECT * FROM public.submit_subscription_vendor_change_cash_handover(
  ARRAY[(SELECT collection_id FROM p8_collection_context)],
  10200,
  'a8200000-0000-4000-8000-000000000061'
);

RESET ROLE;

-- Primary Admin reconciles the separate subscription surcharge cash handover.
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000004',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000004","role":"authenticated","email":"dairybuy@gmail.com"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_handover_review
SELECT * FROM public.review_subscription_vendor_change_cash_handover(
  (SELECT handover_id FROM p8_handover_result),'accept',NULL
);

-- Lower-price change awaits Primary Admin approval; approval credits the wallet
-- and activates the vendor change in the same transaction.
RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_negative_result
SELECT * FROM public.request_subscription_item_vendor_change_settlement(
  'a8200000-0000-4000-8000-000000000021',
  'a8200000-0000-4000-8000-000000000041',
  'p8-settlement-low',
  (SELECT negative_start FROM p8_settlement_dates),
  'a8200000-0000-4000-8000-000000000051'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000005',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000005","role":"authenticated","email":"other-admin@test.invalid"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.throws_ok(
  $$SELECT * FROM public.review_subscription_vendor_change_settlement(
    (SELECT settlement_id FROM p8_negative_result),'approve','Must be Primary Admin'
  )$$,
  '42501',
  'Primary Admin authorization required',
  'a different account with a legacy admin role cannot approve vendor settlement wallet credits'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000004',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000004","role":"authenticated","email":"dairybuy@gmail.com"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_wallet_review
SELECT * FROM public.review_subscription_vendor_change_settlement(
  (SELECT settlement_id FROM p8_negative_result),
  'approve',
  'Approved lower vendor price and wallet credit'
);
INSERT INTO p8_wallet_review_replay
SELECT * FROM public.review_subscription_vendor_change_settlement(
  (SELECT settlement_id FROM p8_negative_result),
  'approve',
  'Approved lower vendor price and wallet credit'
);

-- Zero total difference uses the settlement-aware activation gate without a
-- cash receivable or wallet credit.
RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_zero_result
SELECT * FROM public.request_subscription_item_vendor_change_settlement(
  'a8200000-0000-4000-8000-000000000022',
  'a8200000-0000-4000-8000-000000000042',
  'p8-settlement-zero',
  (SELECT zero_start FROM p8_settlement_dates),
  'a8200000-0000-4000-8000-000000000052'
);

-- A mismatched cash amount is disputed and cannot activate the vendor change.
RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_disputed_result
SELECT * FROM public.request_subscription_item_vendor_change_settlement(
  'a8200000-0000-4000-8000-000000000023',
  'a8200000-0000-4000-8000-000000000043',
  'p8-settlement-high',
  (SELECT disputed_start FROM p8_settlement_dates)+1,
  'a8200000-0000-4000-8000-000000000053'
);

RESET ROLE;
INSERT INTO p8_disputed_collection_context
SELECT c.id,c.idempotency_key
FROM public.subscription_vendor_change_collections c
WHERE c.settlement_id=(SELECT settlement_id FROM p8_disputed_result);

INSERT INTO public.subscription_deliveries
  (id,subscription_id,delivery_date,delivery_slot_id,status,assigned_staff_id,delivered_at)
VALUES
  ('a8200000-0000-4000-8000-000000000062',
   'a8200000-0000-4000-8000-000000000023',
   (SELECT disputed_start FROM p8_settlement_dates),
   '00000000-0000-0000-0000-000000000011',
   'delivered','a8200000-0000-4000-8000-000000000004',pg_catalog.now());

SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000004',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000004","role":"authenticated","email":"dairybuy@gmail.com"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_disputed_collection_result
SELECT * FROM public.record_subscription_vendor_change_collection(
  (SELECT collection_id FROM p8_disputed_collection_context),
  'a8200000-0000-4000-8000-000000000062',
  10199,
  (SELECT idempotency_key FROM p8_disputed_collection_context),
  'P8-SETTLEMENT-DISPUTED',
  'One rupee short for dispute regression'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000004',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000004","role":"authenticated","email":"dairybuy@gmail.com"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_disputed_review
SELECT * FROM public.review_subscription_vendor_change_collection(
  (SELECT collection_id FROM p8_disputed_collection_context),
  'Collection amount mismatch; close settlement without vendor activation'
);

RESET ROLE;

-- A pending higher-price request can be safely cancelled by Primary Admin
-- before the collection delivery takes place; no package payment is touched.
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_cancel_result
SELECT * FROM public.request_subscription_item_vendor_change_settlement(
  'a8200000-0000-4000-8000-000000000023',
  'a8200000-0000-4000-8000-000000000043',
  'p8-settlement-high',
  (SELECT disputed_start FROM p8_settlement_dates)+2,
  'a8200000-0000-4000-8000-000000000056'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000004',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000004","role":"authenticated","email":"dairybuy@gmail.com"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_cancel_review
SELECT * FROM public.cancel_subscription_vendor_change_settlement(
  (SELECT settlement_id FROM p8_cancel_result),
  'Customer withdrew before surcharge collection'
);
INSERT INTO p8_cancel_replay
SELECT * FROM public.cancel_subscription_vendor_change_settlement(
  (SELECT settlement_id FROM p8_cancel_result),
  'Customer withdrew before surcharge collection'
);

RESET ROLE;

SELECT extensions.is(
  (SELECT status FROM p8_positive_result),
  'pending_collection',
  'higher-price vendor change creates a pending separate cash receivable'
);

SELECT extensions.is(
  (SELECT amount_paise FROM p8_positive_result),
  10200::bigint,
  'higher-price settlement snapshots ₹102 across six remaining deliveries after the collection delivery'
);

SELECT extensions.ok(
  (SELECT was_replayed FROM p8_positive_replay)
  AND (SELECT settlement_id FROM p8_positive_replay)=(SELECT settlement_id FROM p8_positive_result),
  'duplicate settlement request with the same idempotency key replays the original ledger row'
);

SELECT extensions.ok(
  (SELECT was_replayed FROM p8_collection_replay)
  AND (SELECT collection_id FROM p8_collection_replay)=(SELECT collection_id FROM p8_collection_result),
  'duplicate exact surcharge collection submission replays the original collection without a second receivable'
);

SELECT extensions.ok(
  (SELECT was_replayed FROM p8_handover_replay)
  AND (SELECT handover_id FROM p8_handover_replay)=(SELECT handover_id FROM p8_handover_result),
  'duplicate cash handover submission replays the original batch without linking collections twice'
);

SELECT extensions.ok(
  (SELECT collection_status='collected' AND vendor_change_id IS NOT NULL FROM p8_collection_result)
  AND (SELECT status='activated' AND vendor_change_id IS NOT NULL
       FROM public.subscription_vendor_change_settlements
       WHERE id=(SELECT settlement_id FROM p8_positive_result)),
  'exact assigned-staff collection activates the vendor change only after cash is confirmed'
);

SELECT extensions.ok(
  (SELECT count(*)=1 FROM public.subscription_item_vendor_changes
   WHERE settlement_id=(SELECT settlement_id FROM p8_positive_result))
  AND (SELECT total_paise=60900 FROM public.subscriptions
       WHERE id='a8200000-0000-4000-8000-000000000020'),
  'vendor activation preserves the frozen prepaid package total and links one vendor-change row to the settlement'
);

SELECT extensions.ok(
  (SELECT handover_status='submitted' AND expected_amount_paise=10200 AND received_amount_paise=10200
   FROM p8_handover_result),
  'separate subscription surcharge handover records the expected and received cash totals'
);

SELECT extensions.is(
  (SELECT handover_status FROM p8_handover_review),
  'accepted',
  'Primary Admin can accept an exact dedicated surcharge cash handover'
);

SELECT extensions.ok(
  (SELECT status='pending_admin_approval' AND settlement_direction='wallet_credit'
     AND amount_paise=11900 FROM p8_negative_result),
  'lower-price vendor change creates a pending Primary Admin wallet-credit request'
);

SELECT extensions.ok(
  (SELECT settlement_status='activated' AND wallet_transaction_id IS NOT NULL
     AND vendor_change_id IS NOT NULL AND amount_paise=11900 FROM p8_wallet_review),
  'Primary Admin approval atomically credits the wallet and activates the lower-price vendor'
);
SELECT extensions.ok(
  (SELECT was_replayed FROM p8_wallet_review_replay)
  AND (SELECT wallet_transaction_id FROM p8_wallet_review_replay)=(SELECT wallet_transaction_id FROM p8_wallet_review)
  AND (SELECT count(*)=1 FROM public.customer_wallet_transactions
       WHERE source_id=(SELECT settlement_id FROM p8_negative_result)
         AND source_type='subscription_vendor_change'),
  'duplicate Primary Admin approval replays the same wallet transaction without double-crediting'
);

SELECT extensions.is(
  (SELECT balance_paise FROM public.customer_wallet_accounts
   WHERE customer_id='a8200000-0000-4000-8000-000000000001'),
  11900::bigint,
  'approved lower-price settlement increases the non-withdrawable customer wallet balance by exact paise'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM public.customer_wallet_transactions t
    WHERE t.id=(SELECT wallet_transaction_id FROM p8_wallet_review)
      AND t.customer_id='a8200000-0000-4000-8000-000000000001'
      AND t.direction='credit' AND t.amount_paise=11900
      AND t.source_type='subscription_vendor_change'
      AND t.source_id=(SELECT settlement_id FROM p8_negative_result)
  ),
  'wallet credit is an append-only ledger entry with a dedicated vendor-change source and settlement reference'
);

SELECT extensions.ok(
  (SELECT settlement_id IS NULL AND status='activated' AND settlement_direction='no_settlement'
   AND vendor_change_id IS NOT NULL AND amount_paise=0 FROM p8_zero_result)
  AND NOT EXISTS (
    SELECT 1 FROM public.subscription_vendor_change_settlements
    WHERE subscription_item_id='a8200000-0000-4000-8000-000000000042'
  ),
  'zero-delta vendor change activates without creating a cash or wallet settlement'
);

SELECT extensions.ok(
  (SELECT collection_status='disputed' AND vendor_change_id IS NULL
   FROM p8_disputed_collection_result)
  AND (SELECT status='disputed' FROM public.subscription_vendor_change_settlements
       WHERE id=(SELECT settlement_id FROM p8_disputed_result)),
  'a partial surcharge collection is disputed and cannot activate the replacement vendor'
);

SELECT extensions.ok(
  (SELECT collection_status='rejected' AND was_replayed=false FROM p8_disputed_review)
  AND (SELECT status='cancelled' FROM public.subscription_vendor_change_settlements
       WHERE id=(SELECT settlement_id FROM p8_disputed_result))
  AND NOT EXISTS (
    SELECT 1 FROM public.subscription_item_vendor_changes
    WHERE settlement_id=(SELECT settlement_id FROM p8_disputed_result)
  ),
  'Primary Admin rejection closes a disputed collection without activating the vendor change'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p8_customer_visibility
SELECT
  (SELECT count(*)::integer FROM public.subscription_vendor_change_settlements
   WHERE id=(SELECT settlement_id FROM p8_positive_result)),
  (SELECT count(*)::integer FROM public.subscription_vendor_change_collections
   WHERE id=(SELECT collection_id FROM p8_collection_context));

SELECT extensions.throws_ok(
  $$SELECT * FROM public.request_subscription_item_vendor_change_settlement(
    'a8200000-0000-4000-8000-000000000020',
    'a8200000-0000-4000-8000-000000000040',
    'p8-settlement-high',
    (SELECT tomorrow FROM p8_settlement_dates),
    'a8200000-0000-4000-8000-000000000054'
  )$$,
  '23514',
  'Only an active owned prepaid subscription can request vendor repricing',
  'a different customer cannot request vendor repricing for another customer subscription'
);

RESET ROLE;

SELECT extensions.is(
  (SELECT settlement_rows FROM p8_customer_visibility),
  0,
  'another customer cannot read the vendor settlement snapshot through RLS'
);
SELECT extensions.is(
  (SELECT collection_rows FROM p8_customer_visibility),
  0,
  'another customer cannot read the surcharge collection through RLS'
);

SELECT extensions.ok(
  (SELECT status='pending_collection' FROM p8_cancel_result)
  AND (SELECT status='cancelled' FROM p8_cancel_review)
  AND (SELECT status='cancelled' FROM public.subscription_vendor_change_settlements
       WHERE id=(SELECT settlement_id FROM p8_cancel_result))
  AND (SELECT status='rejected' AND reviewed_by_admin_id='a8200000-0000-4000-8000-000000000004'
       FROM public.subscription_vendor_change_collections
       WHERE settlement_id=(SELECT settlement_id FROM p8_cancel_result))
  AND NOT EXISTS (
    SELECT 1 FROM public.subscription_item_vendor_changes
    WHERE subscription_item_id='a8200000-0000-4000-8000-000000000043'
      AND effective_from=(SELECT effective_from FROM p8_cancel_result)
  ),
  'Primary Admin cancellation closes the pending surcharge receivable without vendor activation or package payment mutation'
);

SELECT extensions.ok(
  (SELECT was_replayed FROM p8_cancel_replay),
  'duplicate pending-settlement cancellation safely replays without changing ledger history'
);

SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.subscription_vendor_change_settlements','INSERT')
  AND NOT has_table_privilege('authenticated','public.subscription_vendor_change_settlements','UPDATE')
  AND NOT has_table_privilege('authenticated','public.subscription_vendor_change_collections','INSERT')
  AND NOT has_table_privilege('authenticated','public.subscription_vendor_change_cash_handovers','INSERT')
  AND NOT has_table_privilege('authenticated','public.subscription_vendor_change_cash_handover_items','DELETE'),
  'customers and staff cannot directly mutate settlement, collection or handover ledgers'
);

SELECT extensions.ok(
  (SELECT bool_and(c.relrowsecurity) FROM pg_class c
   JOIN pg_namespace n ON n.oid=c.relnamespace
   WHERE n.nspname='public' AND c.relname IN (
     'subscription_vendor_change_settlements',
     'subscription_vendor_change_collections',
     'subscription_vendor_change_cash_handovers',
     'subscription_vendor_change_cash_handover_items'
   ))
  AND EXISTS (
    SELECT 1 FROM pg_constraint c
    WHERE c.conrelid='public.customer_wallet_transactions'::regclass
      AND c.contype='c'
      AND pg_catalog.pg_get_constraintdef(c.oid) ILIKE '%subscription_vendor_change%'
  ),
  'settlement and cash tables have RLS and the wallet ledger permits only the dedicated vendor-change source type'
);

SELECT extensions.ok(
  (SELECT pg_catalog.count(*)=3 FROM pg_trigger
   WHERE NOT tgisinternal AND tgname IN (
     'trg_guard_subscription_vendor_settlement_snapshot',
     'trg_guard_subscription_vendor_collection_snapshot',
     'trg_guard_subscription_vendor_handover_snapshot'
   )),
  'settlement, surcharge receivable and cash handover financial snapshots are immutable after creation'
);

SELECT * FROM extensions.finish();
ROLLBACK;
