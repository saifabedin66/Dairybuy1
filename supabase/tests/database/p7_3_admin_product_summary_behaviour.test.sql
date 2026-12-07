-- P7.3 product summary behavior: immutable item snapshots and separate sales channels.
BEGIN;
SELECT extensions.plan(27);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('d7111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('d7222222-2222-4222-8222-222222222222','authenticated','authenticated',
   'p7-1-report-customer@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='d7111111-1111-4111-8111-111111111111';

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('d7222222-0000-4000-8000-000000000001','d7222222-2222-4222-8222-222222222222',
   '00000000-0000-0000-0000-000000000001','home','P7.1 reporting test','9000000071',
   'P7.1 reporting test address','Kolkata','West Bengal','700046',true);

-- A real active subscription fixture is required by the immutable order-address
-- snapshot trigger. The report must exclude this subscription order from one-time totals.
INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   payment_verified_at,cod_activated_at,address_snapshot)
VALUES
  ('d7222222-0000-4000-8000-000000000020','P7-1-REPORT-SUBSCRIPTION',
   'd7222222-2222-4222-8222-222222222222','d7222222-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   (now() AT TIME ZONE 'Asia/Kolkata')::date+6,
   (now() AT TIME ZONE 'Asia/Kolkata')::date,false,
   3000,0,3000,0,7,'d7222222-aaaa-4aaa-8aaa-000000000020',
   NULL,now(),
   (SELECT to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='d7222222-0000-4000-8000-000000000001'));

-- A subscription order must reference a real delivery row. Keep it scheduled/pending
-- so the fixture represents an upcoming COD delivery, not a fabricated settlement.
INSERT INTO public.subscription_deliveries
  (id,subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,discount_paise,total_paise)
VALUES
  ('d7222222-0000-4000-8000-000000000021',
   'd7222222-0000-4000-8000-000000000020',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,
   '00000000-0000-0000-0000-000000000011','scheduled',3000,0,3000);

INSERT INTO public.orders
  (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,created_at,
   idempotency_key,order_type,subscription_id,subscription_delivery_id,status,subtotal_paise,delivery_fee_paise,total_paise,
   wallet_applied_paise,payment_status,payment_method)
VALUES
  ('d7222222-0000-4000-8000-000000000002','d7222222-2222-4222-8222-222222222222',
   'd7222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,
   (((now() AT TIME ZONE 'Asia/Kolkata')::date::timestamp + interval '00:30') AT TIME ZONE 'Asia/Kolkata'),
   'd7222222-aaaa-4aaa-8aaa-000000000002','one_time',NULL,NULL,'delivered',10000,0,10000,0,'pending','cod'),
  ('d7222222-0000-4000-8000-000000000003','d7222222-2222-4222-8222-222222222222',
   'd7222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,
   (((now() AT TIME ZONE 'Asia/Kolkata')::date::timestamp + interval '00:30') AT TIME ZONE 'Asia/Kolkata'),
   'd7222222-aaaa-4aaa-8aaa-000000000003','one_time',NULL,NULL,'pending_confirmation',5000,0,5000,0,'pending','cod'),
  ('d7222222-0000-4000-8000-000000000004','d7222222-2222-4222-8222-222222222222',
   'd7222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,
   (((now() AT TIME ZONE 'Asia/Kolkata')::date::timestamp + interval '00:30') AT TIME ZONE 'Asia/Kolkata'),
   'd7222222-aaaa-4aaa-8aaa-000000000004','one_time',NULL,NULL,'delivered',5000,0,0,5000,'captured','cod'),
  ('d7222222-0000-4000-8000-000000000005','d7222222-2222-4222-8222-222222222222',
   'd7222222-0000-4000-8000-000000000001','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',
   (now() AT TIME ZONE 'Asia/Kolkata')::date,now(),
   'd7222222-aaaa-4aaa-8aaa-000000000005','subscription',
   'd7222222-0000-4000-8000-000000000020','d7222222-0000-4000-8000-000000000021',
   'pending_confirmation',3000,0,3000,0,'pending','cod');

UPDATE public.subscription_deliveries
SET order_id='d7222222-0000-4000-8000-000000000005'
WHERE id='d7222222-0000-4000-8000-000000000021';

-- Product reporting reads frozen order-line identity and historical prices. The generated
-- subscription delivery order is intentionally not treated as another subscription sale.
INSERT INTO public.order_items
  (order_id,product_variant_id,vendor_id,milk_type,quantity,unit_price_paise,delivery_fee_paise,total_price_paise,
   quantity_litres,product_name_snapshot,variant_name_snapshot,brand_snapshot,
   pack_size_snapshot,vendor_name_snapshot)
VALUES
  ('d7222222-0000-4000-8000-000000000002','milk-cow-500ml','healthy-haryana','cow',
   2,1000,500,2500,0.5,'Frozen One-time Milk','Frozen 500 ml','Historical Brand','500 ml','Historical Vendor'),
  ('d7222222-0000-4000-8000-000000000005','milk-cow-500ml','healthy-haryana','cow',
   1,8000,0,8000,0.5,'Generated Delivery Duplicate','Generated Variant','Historical Brand','500 ml','Historical Vendor');

INSERT INTO public.subscription_items
  (subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
   price_per_delivery_paise,delivery_fee_per_delivery_paise,
   product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
VALUES
  ('d7222222-0000-4000-8000-000000000020','milk-cow-500ml','healthy-haryana','cow',
   1,0.5,8000,0,'Frozen Subscription Milk','Frozen Subscription 500 ml',
   'Historical Vendor',NULL);

SELECT set_config('request.jwt.claim.sub','d7111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d7111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT created_order_count FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL,NULL)),
  3::bigint,
  'created cohort includes all one-time orders in the Kolkata business date'
);
SELECT extensions.is(
  (SELECT created_order_value_paise FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL,NULL)),
  20000::bigint,
  'created cohort sums gross item and delivery value before wallet settlement in integer paise'
);
SELECT extensions.is(
  (SELECT delivered_order_count FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL,NULL)),
  2::bigint,
  'delivered cohort counts only delivered one-time orders by delivery date'
);
SELECT extensions.is(
  (SELECT delivered_order_value_paise FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL,NULL)),
  15000::bigint,
  'delivered gross value includes fully wallet-settled orders and is not confused with COD cash'
);

SELECT extensions.is(
  (SELECT order_count FROM public.get_admin_reporting_order_status_breakdown(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE order_status='delivered'),
  2::bigint,
  'status breakdown counts both delivered one-time orders in the created cohort'
);
SELECT extensions.is(
  (SELECT gross_order_value_paise FROM public.get_admin_reporting_order_status_breakdown(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE order_status='delivered'),
  15000::bigint,
  'delivered status value includes the full pre-wallet order value'
);
SELECT extensions.is(
  (SELECT sum(order_count)::bigint FROM public.get_admin_reporting_order_status_breakdown(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)),
  3::bigint,
  'status breakdown covers all created one-time orders without subscription duplication'
);

SELECT extensions.is(
  (SELECT COALESCE(sum(order_count),0)::bigint FROM public.get_admin_reporting_order_status_breakdown(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000099',NULL)),
  0::bigint,
  'service-area filter is applied before status aggregation'
);
SELECT extensions.is(
  (SELECT COALESCE(sum(order_count),0)::bigint FROM public.get_admin_reporting_order_status_breakdown(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    NULL,'00000000-0000-0000-0000-000000000099')),
  0::bigint,
  'delivery-slot filter is applied before status aggregation'
);

SELECT extensions.is(
  (SELECT COALESCE(sum(order_count),0)::bigint FROM public.get_admin_reporting_order_status_breakdown(
    (now() AT TIME ZONE 'Asia/Kolkata')::date - 1,
    (now() AT TIME ZONE 'Asia/Kolkata')::date - 1,NULL,NULL)),
  0::bigint,
  'Kolkata created-date boundary excludes orders outside the selected business date'
);
SELECT extensions.is(
  (SELECT created_order_count FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL,'pending_confirmation')),
  1::bigint,
  'status filter applies consistently to the created-order cohort'
);
SELECT extensions.is(
  (SELECT delivered_order_count FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL,'pending_confirmation')),
  0::bigint,
  'pending status filter cannot leak delivered orders into delivered cohort'
);
SELECT extensions.is(
  (SELECT created_order_count FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000099',NULL,NULL)),
  0::bigint,
  'service-area filter is applied before aggregation'
);
SELECT extensions.is(
  (SELECT created_order_count FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    NULL,'00000000-0000-0000-0000-000000000099',NULL)),
  0::bigint,
  'delivery-slot filter is applied before aggregation'
);
SELECT extensions.is(
  (SELECT created_order_count FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date - 1,
    (now() AT TIME ZONE 'Asia/Kolkata')::date - 1,NULL,NULL,NULL)),
  0::bigint,
  'Kolkata date boundary excludes orders outside the selected business date'
);

SELECT set_config('request.jwt.claim.sub','d7222222-2222-4222-8222-222222222222',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d7222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
RESET ROLE;
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $pgtap$SELECT * FROM public.get_admin_reporting_order_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL,NULL)$pgtap$,
  '42501',
  'Only Primary Admin can view reporting summaries',
  'ordinary customer cannot read the Primary Admin reporting aggregate'
);

SELECT extensions.throws_ok(
  $pgtap$SELECT * FROM public.get_admin_reporting_order_status_breakdown(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)$pgtap$,
  '42501',
  'Only Primary Admin can view reporting summaries',
  'ordinary customer cannot read the Primary Admin order status breakdown'
);

RESET ROLE;

-- Restore the Primary Admin identity for the product report assertions after the
-- preceding customer-denial checks changed the request JWT claims.
SELECT set_config('request.jwt.claim.sub','d7111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d7111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT count(*)::bigint FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)),
  2::bigint,
  'report returns separate one-time and subscription-per-delivery product groups'
);
SELECT extensions.is(
  (SELECT line_count FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE sales_channel='one_time'),
  1::bigint,
  'one-time product group counts only one-time order item lines'
);
SELECT extensions.is(
  (SELECT item_quantity FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE sales_channel='one_time'),
  2::bigint,
  'one-time product quantity comes from historical order-line quantity'
);
SELECT extensions.is(
  (SELECT line_value_paise FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE sales_channel='one_time'),
  2000::bigint,
  'one-time product value subtracts the separately recorded delivery fee from the frozen item total'
);
SELECT extensions.is(
  (SELECT product_name FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE sales_channel='one_time'),
  'Frozen One-time Milk',
  'one-time product name uses the immutable checkout snapshot'
);
SELECT extensions.is(
  (SELECT item_quantity FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE sales_channel='subscription_per_delivery'),
  1::bigint,
  'subscription product quantity reports the per-delivery subscription item, not generated order rows'
);
SELECT extensions.is(
  (SELECT line_value_paise FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE sales_channel='subscription_per_delivery'),
  8000::bigint,
  'subscription product value uses frozen per-delivery price times quantity'
);
SELECT extensions.is(
  (SELECT fallback_value_line_count FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)
   WHERE sales_channel='subscription_per_delivery'),
  1::bigint,
  'legacy subscription line with no frozen line total is counted as using its frozen unit-price fallback'
);
SELECT extensions.is(
  (SELECT COALESCE(sum(line_count),0)::bigint FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    '00000000-0000-0000-0000-000000000099',NULL)),
  0::bigint,
  'service-area filter is applied to both product cohorts'
);

SELECT set_config('request.jwt.claim.sub','d7222222-2222-4222-8222-222222222222',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d7222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
SELECT extensions.throws_ok(
  $pgtap$SELECT * FROM public.get_admin_reporting_product_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date,NULL,NULL)$pgtap$,
  '42501',
  'Only Primary Admin can view product reporting summaries',
  'ordinary customer cannot read Primary Admin product aggregates'
);

SELECT * FROM extensions.finish();
ROLLBACK;
