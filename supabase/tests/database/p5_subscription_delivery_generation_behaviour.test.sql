-- P5 behavior regression for subscription delivery generation and replays.
-- All synthetic Auth/database rows are rolled back at the end.
BEGIN;
SELECT extensions.plan(38);

CREATE TEMP TABLE p5_generation_context ON COMMIT DROP AS
SELECT (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1 AS delivery_date;
SELECT pg_catalog.set_config('test.p5_generation_date',delivery_date::text,true)
FROM p5_generation_context;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('a6600000-0000-4000-8000-000000000001','authenticated','authenticated',
   'dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P5 Generation"}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('a6600000-0000-4000-8000-000000000010','a6600000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P5 Generation','9000000660',
   'P5 Generation Test Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   payment_verified_at,cod_activated_at,address_snapshot)
VALUES
  ('a6600000-0000-4000-8000-000000000020','P5-GENERATE-COD','a6600000-0000-4000-8000-000000000001',
   'a6600000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','7_day','active',
   (SELECT delivery_date FROM p5_generation_context),(SELECT delivery_date FROM p5_generation_context)+6,
   (SELECT delivery_date FROM p5_generation_context),false,28700,0,28700,0,7,
   'a6600000-0000-4000-8000-000000000030',NULL,pg_catalog.now(),
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='a6600000-0000-4000-8000-000000000010')),
  ('a6600000-0000-4000-8000-000000000021','P5-GENERATE-SKIP','a6600000-0000-4000-8000-000000000001',
   'a6600000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','7_day','active',
   (SELECT delivery_date FROM p5_generation_context),(SELECT delivery_date FROM p5_generation_context)+6,
   (SELECT delivery_date FROM p5_generation_context),false,28700,0,28700,0,7,
   'a6600000-0000-4000-8000-000000000031',NULL,pg_catalog.now(),
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='a6600000-0000-4000-8000-000000000010')),
  ('a6600000-0000-4000-8000-000000000022','P5-GENERATE-PREPAID','a6600000-0000-4000-8000-000000000001',
   'a6600000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','7_day','active',
   (SELECT delivery_date FROM p5_generation_context),(SELECT delivery_date FROM p5_generation_context)+6,
   (SELECT delivery_date FROM p5_generation_context),false,28700,0,28700,0,7,
   'a6600000-0000-4000-8000-000000000032',pg_catalog.now(),NULL,
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='a6600000-0000-4000-8000-000000000010')),
  ('a6600000-0000-4000-8000-000000000023','P5-GENERATE-PAUSED','a6600000-0000-4000-8000-000000000001',
   'a6600000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','7_day','paused',
   (SELECT delivery_date FROM p5_generation_context),(SELECT delivery_date FROM p5_generation_context)+6,
   (SELECT delivery_date FROM p5_generation_context),false,28700,0,28700,0,7,
   'a6600000-0000-4000-8000-000000000033',NULL,pg_catalog.now(),
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='a6600000-0000-4000-8000-000000000010'));

INSERT INTO public.subscription_items
  (subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
   price_per_delivery_paise,delivery_fee_per_delivery_paise,
   product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
SELECT s.id,'milk-cow-500ml','healthy-haryana','cow',1,0.5,4100,0,
       'Cow Milk','Cow Milk 500 ml','Healthy Haryana',4100
FROM public.subscriptions s
WHERE s.id IN (
  'a6600000-0000-4000-8000-000000000020',
  'a6600000-0000-4000-8000-000000000021',
  'a6600000-0000-4000-8000-000000000022',
  'a6600000-0000-4000-8000-000000000023'
);

INSERT INTO public.payments
  (subscription_id,amount_paise,currency,gateway,gateway_payment_id,status,method)
VALUES
  ('a6600000-0000-4000-8000-000000000020',28700,'INR','cod',NULL,'pending','cod'),
  ('a6600000-0000-4000-8000-000000000021',28700,'INR','cod',NULL,'pending','cod'),
  ('a6600000-0000-4000-8000-000000000022',28700,'INR','razorpay','p5-generation-capture','captured','upi'),
  ('a6600000-0000-4000-8000-000000000023',28700,'INR','cod',NULL,'pending','cod');

INSERT INTO public.subscription_skip_records
  (subscription_id,skip_date,reason,idempotency_key,created_by)
VALUES
  ('a6600000-0000-4000-8000-000000000021',
   (SELECT delivery_date FROM p5_generation_context),'P5 generator test',
   'a6600000-0000-4000-8000-000000000041','a6600000-0000-4000-8000-000000000001');

SELECT extensions.ok(
  has_function_privilege('service_role','public.generate_subscription_deliveries(date)','EXECUTE')
  AND NOT has_function_privilege('authenticated','public.generate_subscription_deliveries(date)','EXECUTE')
  AND NOT has_function_privilege('anon','public.generate_subscription_deliveries(date)','EXECUTE'),
  'only service_role can invoke delivery generation'
);
SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.replace(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure),' ',''),
    's.start_date<=p_delivery_date')>0
  AND pg_catalog.strpos(pg_catalog.replace(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure),' ',''),
    's.end_date>=p_delivery_date')>0,
  'generation eligibility remains bounded by subscription start and end dates'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub','a6600000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"a6600000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT * FROM public.generate_subscription_deliveries(
    current_setting('test.p5_generation_date')::date)$$,
  '42501',NULL,
  'an authenticated customer cannot invoke the service-role generator'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.role','service_role',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"role":"service_role"}',true);
CREATE TEMP TABLE p5_generation_first_result ON COMMIT DROP AS
SELECT * FROM public.generate_subscription_deliveries(
  current_setting('test.p5_generation_date')::date);
SELECT extensions.is(
  (SELECT generated_count FROM p5_generation_first_result),
  2,
  'generator creates one delivery for each eligible COD and verified prepaid subscription'
);
SELECT extensions.is(
  (SELECT skipped_count FROM p5_generation_first_result),
  1,
  'generator counts the customer-skipped date separately from generated deliveries'
);
SELECT extensions.is(
  (SELECT replayed_count FROM p5_generation_first_result),
  0,
  'first invocation does not report a replay'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_deliveries
   WHERE delivery_date=current_setting('test.p5_generation_date')::date),
  3,
  'first invocation creates exactly two scheduled rows and one skipped row'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_deliveries
   WHERE delivery_date=current_setting('test.p5_generation_date')::date AND status='scheduled'),
  2,
  'eligible COD and prepaid rows are scheduled'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_deliveries
   WHERE delivery_date=current_setting('test.p5_generation_date')::date AND status='skipped'),
  1,
  'a customer skip record becomes one skipped delivery'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_deliveries
   WHERE subscription_id='a6600000-0000-4000-8000-000000000023'),
  0,
  'paused subscriptions are not scheduled'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.orders
   WHERE subscription_id IN ('a6600000-0000-4000-8000-000000000020',
                             'a6600000-0000-4000-8000-000000000021',
                             'a6600000-0000-4000-8000-000000000022')),
  2,
  'only non-skipped generated deliveries create orders'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_deliveries d
   JOIN public.orders o ON o.id=d.order_id
   WHERE d.delivery_date=current_setting('test.p5_generation_date')::date
     AND o.subscription_id=d.subscription_id AND o.subscription_delivery_id=d.id),
  2,
  'each generated delivery links exactly one order to the same subscription and delivery row'
);
SELECT extensions.is(
  (SELECT payment_status::text||'/'||payment_method FROM public.orders
   WHERE subscription_id='a6600000-0000-4000-8000-000000000020'),
  'pending/cod',
  'COD delivery order remains pending until cash collection'
);
SELECT extensions.is(
  (SELECT payment_status::text||'/'||payment_method FROM public.orders
   WHERE subscription_id='a6600000-0000-4000-8000-000000000022'),
  'captured/online',
  'verified prepaid delivery order remains captured online'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.payments p
   JOIN public.orders o ON o.id=p.order_id
   WHERE o.subscription_id='a6600000-0000-4000-8000-000000000020'
     AND p.gateway='cod' AND p.method='cod' AND p.status='pending'),
  1,
  'COD delivery receives exactly one separate pending COD payment'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.payments p
   JOIN public.orders o ON o.id=p.order_id
   WHERE o.subscription_id='a6600000-0000-4000-8000-000000000022'),
  0,
  'prepaid delivery does not create a duplicate order-scoped payment'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscriptions
   WHERE id IN ('a6600000-0000-4000-8000-000000000020',
                'a6600000-0000-4000-8000-000000000021',
                'a6600000-0000-4000-8000-000000000022')
     AND next_delivery_date=(SELECT delivery_date+1 FROM p5_generation_context)),
  3,
  'generated and skipped subscriptions advance exactly one delivery date'
);
SELECT extensions.is(
  (SELECT next_delivery_date FROM public.subscriptions
   WHERE id='a6600000-0000-4000-8000-000000000023'),
  (SELECT delivery_date FROM p5_generation_context),
  'paused subscription next-delivery date is unchanged'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.inventory_movements m
   JOIN public.orders o ON o.id::text=m.reference_id
   WHERE o.subscription_id IN ('a6600000-0000-4000-8000-000000000020',
                                'a6600000-0000-4000-8000-000000000022')),
  0,
  'centrally supplied subscription milk creates no physical inventory movements'
);

RESET ROLE;
UPDATE public.user_roles SET role='admin'
WHERE user_id='a6600000-0000-4000-8000-000000000001';
SELECT pg_catalog.set_config('request.jwt.claim.sub','a6600000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"a6600000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT delivery_status FROM public.dispatch_subscription_delivery_as_primary_admin(
    (SELECT id FROM public.subscription_deliveries
     WHERE subscription_id='a6600000-0000-4000-8000-000000000020'
       AND delivery_date=current_setting('test.p5_generation_date')::date))),
  'out_for_delivery'::public.delivery_status_enum,
  'Primary Admin can dispatch a centrally supplied milk delivery'
);
SELECT extensions.is(
  (SELECT delivery_status FROM public.complete_subscription_delivery(
    (SELECT id FROM public.subscription_deliveries
     WHERE subscription_id='a6600000-0000-4000-8000-000000000020'
       AND delivery_date=current_setting('test.p5_generation_date')::date))),
  'delivered'::public.delivery_status_enum,
  'Primary Admin can complete centrally supplied milk without a physical reservation'
);
SELECT extensions.is(
  (SELECT p.status::text FROM public.payments p
   JOIN public.orders o ON o.id=p.order_id
   WHERE o.subscription_id='a6600000-0000-4000-8000-000000000020'),
  'pending',
  'completing COD delivery leaves cash payment pending'
);

-- Inject a legacy reservation against the still-scheduled all-milk prepaid delivery.
-- Both terminal RPCs must fail closed before consuming or releasing that stale ledger.
RESET ROLE;
INSERT INTO public.inventory
  (product_variant_id,service_area_id,available_stock,reserved_stock,safety_stock)
VALUES
  ('milk-cow-500ml','00000000-0000-0000-0000-000000000001',10,1,0)
ON CONFLICT (product_variant_id,service_area_id) DO UPDATE
SET available_stock=10,reserved_stock=1,safety_stock=0;
INSERT INTO public.inventory_movements
  (inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT i.id,1,'order_reservation',o.id::text,
       'P5 injected legacy reservation regression',
       'a6600000-0000-4000-8000-000000000001'
FROM public.inventory i
JOIN public.orders o ON o.subscription_id='a6600000-0000-4000-8000-000000000022'
WHERE i.product_variant_id='milk-cow-500ml'
  AND i.service_area_id='00000000-0000-0000-0000-000000000001';

SELECT pg_catalog.set_config('request.jwt.claim.sub','a6600000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"a6600000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT delivery_status FROM public.dispatch_subscription_delivery_as_primary_admin(
    (SELECT id FROM public.subscription_deliveries
     WHERE subscription_id='a6600000-0000-4000-8000-000000000022'
       AND delivery_date=current_setting('test.p5_generation_date')::date))),
  'out_for_delivery'::public.delivery_status_enum,
  'the second centrally supplied milk delivery can be dispatched for stale-ledger regression'
);
SELECT extensions.throws_ok(
  $stmt$SELECT * FROM public.complete_subscription_delivery(
    (SELECT id FROM public.subscription_deliveries
     WHERE subscription_id='a6600000-0000-4000-8000-000000000022'
       AND delivery_date=current_setting('test.p5_generation_date')::date))$stmt$,
  '23514',NULL,
  'completion rejects a centrally supplied milk order with a stale physical reservation'
);
SELECT extensions.throws_ok(
  $stmt$SELECT * FROM public.fail_subscription_delivery(
    (SELECT id FROM public.subscription_deliveries
     WHERE subscription_id='a6600000-0000-4000-8000-000000000022'
       AND delivery_date=current_setting('test.p5_generation_date')::date),
    'P5 stale reservation regression')$stmt$,
  '23514',NULL,
  'failed delivery rejects a centrally supplied milk order with a stale physical reservation'
);
SELECT extensions.is(
  (SELECT available_stock FROM public.inventory
   WHERE product_variant_id='milk-cow-500ml'
     AND service_area_id='00000000-0000-0000-0000-000000000001'),
  10,
  'stale milk reservation rejection leaves available stock unchanged'
);
SELECT extensions.is(
  (SELECT reserved_stock FROM public.inventory
   WHERE product_variant_id='milk-cow-500ml'
     AND service_area_id='00000000-0000-0000-0000-000000000001'),
  1,
  'stale milk reservation rejection leaves reserved stock unchanged'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.inventory_movements
   WHERE reference_id=(SELECT id::text FROM public.orders
     WHERE subscription_id='a6600000-0000-4000-8000-000000000022')
     AND movement_type IN ('order_reservation','order_reservation_release','order_fulfilled')),
  1,
  'stale milk reservation rejection writes no release or fulfillment movement'
);
SELECT extensions.is(
  (SELECT status::text FROM public.subscription_deliveries
   WHERE subscription_id='a6600000-0000-4000-8000-000000000022'
     AND delivery_date=current_setting('test.p5_generation_date')::date),
  'out_for_delivery',
  'rejected stale-reservation transitions leave the delivery operationally unchanged'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.cod_collections c
   JOIN public.orders o ON o.id=c.order_id
   WHERE o.subscription_id='a6600000-0000-4000-8000-000000000020'),
  0,
  'completing COD delivery does not create a cash collection'
);
SELECT pg_catalog.set_config('request.jwt.claim.role','service_role',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"role":"service_role"}',true);

SELECT extensions.is(
  (SELECT generated_count FROM public.generate_subscription_deliveries(
    current_setting('test.p5_generation_date')::date)),
  0,
  'same-date retry creates no additional delivery'
);
SELECT extensions.is(
  (SELECT skipped_count FROM public.generate_subscription_deliveries(
    current_setting('test.p5_generation_date')::date)),
  0,
  'same-date retry creates no additional skipped row'
);
SELECT extensions.is(
  (SELECT replayed_count FROM public.generate_subscription_deliveries(
    current_setting('test.p5_generation_date')::date)),
  0,
  'same-date retry after cursor advancement does not reprocess subscriptions'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_deliveries
   WHERE delivery_date=current_setting('test.p5_generation_date')::date),
  3,
  'same-date retry leaves delivery rows unchanged'
);

-- Restore a stale generation cursor to exercise the generator's replay branch.
RESET ROLE;
UPDATE public.subscriptions
SET next_delivery_date=current_setting('test.p5_generation_date')::date
WHERE id='a6600000-0000-4000-8000-000000000020';
SELECT pg_catalog.set_config('request.jwt.claim.role','service_role',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"role":"service_role"}',true);
SELECT extensions.is(
  (SELECT replayed_count FROM public.generate_subscription_deliveries(
    current_setting('test.p5_generation_date')::date)),
  1,
  'an existing delivery with a stale subscription cursor is counted as a replay'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_deliveries
   WHERE delivery_date=current_setting('test.p5_generation_date')::date),
  3,
  'replay leaves the per-subscription/date/slot delivery count unchanged'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.orders
   WHERE subscription_id='a6600000-0000-4000-8000-000000000020'),
  1,
  'replay does not create a duplicate order'
);
SELECT extensions.is(
  (SELECT next_delivery_date FROM public.subscriptions
   WHERE id='a6600000-0000-4000-8000-000000000020'),
  current_setting('test.p5_generation_date')::date+1,
  'replay advances the stale subscription cursor once'
);

SELECT * FROM extensions.finish();
ROLLBACK;
