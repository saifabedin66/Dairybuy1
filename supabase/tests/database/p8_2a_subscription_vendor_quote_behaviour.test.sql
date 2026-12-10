-- P8.2-A behavior regression: prepaid package-day eligibility and one maximum basket fee.
-- Synthetic customers, vendors, products, subscriptions and delivery rows are rolled back.
BEGIN;
SELECT extensions.plan(10);

CREATE TEMP TABLE p8_quote_context ON COMMIT DROP AS
SELECT
  (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1 AS seven_day_start,
  (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 10 AS thirty_day_start;
GRANT SELECT ON p8_quote_context TO authenticated;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('a8200000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p8-quote-customer@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Quote Customer"}'::jsonb),
  ('a8200000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p8-quote-other@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Quote Other"}'::jsonb),
  ('a8200000-0000-4000-8000-000000000003','authenticated','authenticated',
   'p8-quote-staff@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P8 Quote Staff"}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('a8200000-0000-4000-8000-000000000010','a8200000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P8 Quote Customer','9000000820',
   'P8 Quote Test Road','Kolkata','West Bengal','700046',true),
  ('a8200000-0000-4000-8000-000000000011','a8200000-0000-4000-8000-000000000002',
   '00000000-0000-0000-0000-000000000001','home','P8 Quote Other','9000000821',
   'P8 Quote Other Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.categories(id,name,slug,description,display_order,is_active)
VALUES('p8-quote-category','P8 Quote Milk','p8-quote-milk','P8 quote test category',900,true);

INSERT INTO public.products(id,category_id,name,slug,product_type,requires_vendor_selection,is_active)
VALUES('p8-quote-milk','p8-quote-category','P8 Quote Cow Milk','p8-quote-cow-milk',
       'standard_milk',true,true);

INSERT INTO public.product_variants
  (id,product_id,variant_name,brand,pack_size,pack_unit,unit_quantity,final_price_paise,is_orderable)
VALUES
  ('p8-quote-milk-500ml','p8-quote-milk','P8 Quote 500 ml','P8 Quote','500 ml','ml',0.5,4600,true),
  ('p8-quote-milk-1l','p8-quote-milk','P8 Quote 1 L','P8 Quote','1 L','l',1,9200,true);

INSERT INTO public.vendors(id,name,code,vendor_type,is_approved,ordering_enabled)
VALUES
  ('p8-quote-old-vendor','P8 Quote Old Vendor','P8QOLD','milk_vendor',true,true),
  ('p8-quote-new-vendor','P8 Quote New Vendor','P8QNEW','milk_vendor',true,true);

INSERT INTO public.vendor_products(vendor_id,product_id,milk_type,is_active)
VALUES
  ('p8-quote-old-vendor','p8-quote-milk','cow',true),
  ('p8-quote-new-vendor','p8-quote-milk','cow',true);

INSERT INTO public.vendor_prices
  (vendor_id,product_variant_id,milk_type,price_per_delivery_paise,delivery_fee_paise,
   total_customer_delivery_paise,effective_from,effective_to,is_current)
VALUES
  ('p8-quote-new-vendor','p8-quote-milk-500ml','cow',4600,1200,5800,pg_catalog.now()-interval '1 day',NULL,true),
  ('p8-quote-new-vendor','p8-quote-milk-1l','cow',9200,1200,10400,pg_catalog.now()-interval '1 day',NULL,true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   payment_verified_at,cod_activated_at,billing_model,address_snapshot)
VALUES
  ('a8200000-0000-4000-8000-000000000020','P8-QUOTE-7DAY',
   'a8200000-0000-4000-8000-000000000001','a8200000-0000-4000-8000-000000000010',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',(SELECT seven_day_start FROM p8_quote_context),
   (SELECT seven_day_start FROM p8_quote_context)+6,
   (SELECT seven_day_start FROM p8_quote_context),false,12200,0,13100,900,7,
   'a8200000-0000-4000-8000-000000000030',NULL,pg_catalog.now(),'prepaid_package_cod',
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a WHERE a.id='a8200000-0000-4000-8000-000000000010')),
  ('a8200000-0000-4000-8000-000000000021','P8-QUOTE-30DAY',
   'a8200000-0000-4000-8000-000000000001','a8200000-0000-4000-8000-000000000010',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '30_day','active',(SELECT thirty_day_start FROM p8_quote_context),
   (SELECT thirty_day_start FROM p8_quote_context)+29,
   (SELECT thirty_day_start FROM p8_quote_context),false,500000,8000,537000,45000,30,
   'a8200000-0000-4000-8000-000000000031',NULL,pg_catalog.now(),'prepaid_package_cod',
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a WHERE a.id='a8200000-0000-4000-8000-000000000010'));

INSERT INTO public.subscription_items
  (id,subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
   price_per_delivery_paise,delivery_fee_per_delivery_paise,
   product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
VALUES
  ('a8200000-0000-4000-8000-000000000040','a8200000-0000-4000-8000-000000000020',
   'p8-quote-milk-1l','p8-quote-old-vendor','cow',1,1,7800,400,
   'P8 Quote Milk','P8 Quote 1 L','P8 Quote Old Vendor',54600),
  ('a8200000-0000-4000-8000-000000000041','a8200000-0000-4000-8000-000000000020',
   'p8-quote-milk-500ml','p8-quote-old-vendor','cow',1,0.5,4100,900,
   'P8 Quote Milk','P8 Quote 500 ml','P8 Quote Old Vendor',28700),
  ('a8200000-0000-4000-8000-000000000042','a8200000-0000-4000-8000-000000000021',
   'p8-quote-milk-1l','p8-quote-old-vendor','cow',2,1,7800,400,
   'P8 Quote Milk','P8 Quote 1 L','P8 Quote Old Vendor',468000),
  ('a8200000-0000-4000-8000-000000000043','a8200000-0000-4000-8000-000000000021',
   'p8-quote-milk-500ml','p8-quote-old-vendor','cow',1,0.5,4100,1500,
   'P8 Quote Milk','P8 Quote 500 ml','P8 Quote Old Vendor',123000);

INSERT INTO public.subscription_day_allocations(subscription_id,delivery_date,allocated_amount_paise,status)
SELECT 'a8200000-0000-4000-8000-000000000020',
       (SELECT seven_day_start FROM p8_quote_context)+g.day_no,1000,'scheduled'
FROM generate_series(0,6) AS g(day_no);

INSERT INTO public.subscription_day_allocations(subscription_id,delivery_date,allocated_amount_paise,status)
SELECT 'a8200000-0000-4000-8000-000000000021',
       (SELECT thirty_day_start FROM p8_quote_context)+g.day_no,17900,'scheduled'
FROM generate_series(0,29) AS g(day_no);

-- Five of seven days are ineligible: assigned, out-for-delivery, delivered,
-- skipped, and failed. The two ungenerated future allocation rows remain eligible.
INSERT INTO public.subscription_deliveries
  (subscription_id,delivery_date,delivery_slot_id,status,assigned_staff_id,delivered_at)
SELECT 'a8200000-0000-4000-8000-000000000020',
       (SELECT seven_day_start FROM p8_quote_context)+g.day_no,
       '00000000-0000-0000-0000-000000000011',
       g.delivery_status,
       CASE WHEN g.delivery_status IN ('assigned','out_for_delivery','failed')
            THEN 'a8200000-0000-4000-8000-000000000003'::uuid ELSE NULL END,
       CASE WHEN g.delivery_status='delivered' THEN pg_catalog.now() ELSE NULL END
FROM (VALUES
  (0,'assigned'::public.delivery_status_enum),
  (1,'out_for_delivery'::public.delivery_status_enum),
  (2,'delivered'::public.delivery_status_enum),
  (3,'skipped'::public.delivery_status_enum),
  (4,'failed'::public.delivery_status_enum)
) AS g(day_no,delivery_status);

INSERT INTO public.subscription_skip_records(subscription_id,skip_date,reason,idempotency_key,created_by)
VALUES('a8200000-0000-4000-8000-000000000020',
       (SELECT seven_day_start FROM p8_quote_context)+3,
       'P8 quote skip fixture','a8200000-0000-4000-8000-000000000050',
       'a8200000-0000-4000-8000-000000000001');

-- Four of thirty days are ineligible. Twenty-six package allocation rows remain.
INSERT INTO public.subscription_deliveries
  (subscription_id,delivery_date,delivery_slot_id,status,assigned_staff_id,delivered_at)
SELECT 'a8200000-0000-4000-8000-000000000021',
       (SELECT thirty_day_start FROM p8_quote_context)+g.day_no,
       '00000000-0000-0000-0000-000000000011',
       g.delivery_status,
       CASE WHEN g.delivery_status IN ('assigned','out_for_delivery')
            THEN 'a8200000-0000-4000-8000-000000000003'::uuid ELSE NULL END,
       CASE WHEN g.delivery_status='delivered' THEN pg_catalog.now() ELSE NULL END
FROM (VALUES
  (0,'assigned'::public.delivery_status_enum),
  (1,'out_for_delivery'::public.delivery_status_enum),
  (2,'delivered'::public.delivery_status_enum),
  (3,'skipped'::public.delivery_status_enum)
) AS g(day_no,delivery_status);

INSERT INTO public.subscription_skip_records(subscription_id,skip_date,reason,idempotency_key,created_by)
VALUES('a8200000-0000-4000-8000-000000000021',
       (SELECT thirty_day_start FROM p8_quote_context)+3,
       'P8 quote 30-day skip fixture','a8200000-0000-4000-8000-000000000051',
       'a8200000-0000-4000-8000-000000000001');

SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT eligible_delivery_count FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000020',
    'a8200000-0000-4000-8000-000000000040',
    'p8-quote-new-vendor',
    (SELECT seven_day_start FROM p8_quote_context)+5
  )),
  2,
  '7-day quote counts the two remaining ungenerated package days, excluding five ineligible states'
);

SELECT extensions.is(
  (SELECT difference_per_delivery_paise FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000020',
    'a8200000-0000-4000-8000-000000000040',
    'p8-quote-new-vendor',
    (SELECT seven_day_start FROM p8_quote_context)+5
  )),
  1700::bigint,
  '7-day quote applies the product delta plus the basket fee increase once'
);

SELECT extensions.is(
  (SELECT total_difference_paise FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000020',
    'a8200000-0000-4000-8000-000000000040',
    'p8-quote-new-vendor',
    (SELECT seven_day_start FROM p8_quote_context)+5
  )),
  3400::bigint,
  '7-day total is the per-delivery delta multiplied by two eligible days'
);

SELECT extensions.is(
  (SELECT new_basket_delivery_fee_paise FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000020',
    'a8200000-0000-4000-8000-000000000040',
    'p8-quote-new-vendor',
    (SELECT seven_day_start FROM p8_quote_context)+5
  )),
  1200,
  '7-day replacement uses the new maximum basket fee, not one fee per item'
);

SELECT extensions.is(
  (SELECT eligible_delivery_count FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000021',
    'a8200000-0000-4000-8000-000000000042',
    'p8-quote-new-vendor',
    (SELECT thirty_day_start FROM p8_quote_context)+4
  )),
  26,
  '30-day quote counts all twenty-six remaining package days despite daily-only delivery generation'
);

SELECT extensions.is(
  (SELECT difference_per_delivery_paise FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000021',
    'a8200000-0000-4000-8000-000000000042',
    'p8-quote-new-vendor',
    (SELECT thirty_day_start FROM p8_quote_context)+4
  )),
  2800::bigint,
  '30-day quote multiplies the product delta by quantity two while the unchanged maximum fee is not duplicated'
);

SELECT extensions.is(
  (SELECT total_difference_paise FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000021',
    'a8200000-0000-4000-8000-000000000042',
    'p8-quote-new-vendor',
    (SELECT thirty_day_start FROM p8_quote_context)+4
  )),
  72800::bigint,
  '30-day aggregate settlement equals ₹728 across twenty-six eligible days'
);

SELECT extensions.is(
  (SELECT old_basket_delivery_fee_paise FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000021',
    'a8200000-0000-4000-8000-000000000042',
    'p8-quote-new-vendor',
    (SELECT thirty_day_start FROM p8_quote_context)+4
  )),
  1500,
  'old basket fee is the maximum frozen item fee candidate'
);

SELECT extensions.is(
  (SELECT new_basket_delivery_fee_paise FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000021',
    'a8200000-0000-4000-8000-000000000042',
    'p8-quote-new-vendor',
    (SELECT thirty_day_start FROM p8_quote_context)+4
  )),
  1500,
  'a lower replacement fee does not reduce the basket fee while another item has a higher candidate'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_item_vendor_changes
   WHERE subscription_id IN (
     'a8200000-0000-4000-8000-000000000020',
     'a8200000-0000-4000-8000-000000000021'
   )),
  0,
  'read-only quote never schedules a vendor change'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub','a8200000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"a8200000-0000-4000-8000-000000000002","role":"authenticated"}',true);

SELECT extensions.throws_ok(
  $$SELECT * FROM public.quote_subscription_item_vendor_change(
    'a8200000-0000-4000-8000-000000000020',
    'a8200000-0000-4000-8000-000000000040',
    'p8-quote-new-vendor',
    (SELECT seven_day_start FROM p8_quote_context)+5
  )$$,
  '23514',
  'Only an active owned subscription can be repriced',
  'a different customer cannot quote another customer subscription'
);

SELECT * FROM extensions.finish();
ROLLBACK;
