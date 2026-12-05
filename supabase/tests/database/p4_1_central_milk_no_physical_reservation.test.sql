-- P4.1 contract: subscriptions contain milk only and milk is centrally supplied.
-- Generated subscription deliveries must not reserve physical inventory.
-- The behavioural fixtures also prove mixed COD carts reserve only non-milk lines.
BEGIN;
SELECT extensions.plan(20);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'public.inventory') = 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'public.inventory_movements') = 0,
  'subscription delivery generation does not read or mutate physical inventory'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'payment_verified_at IS NOT NULL') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'p.status=''captured''') > 0,
  'subscription delivery generation retains verified captured-payment gates'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'INSERT INTO public.orders') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'INSERT INTO public.order_items') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ), 'INSERT INTO public.subscription_deliveries') > 0,
  'subscription delivery generation continues to create delivery, order and item snapshots'
);

CREATE TEMP TABLE p41_context ON COMMIT DROP AS
SELECT (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1 AS delivery_date;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('c4410000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p41-subscription@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('c4410000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p41-cod@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('c4410000-0000-4000-8000-000000000010','c4410000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P4.1 Subscription Customer','9000000441',
   'P4.1 subscription address','Kolkata','West Bengal','700046',true),
  ('c4410000-0000-4000-8000-000000000011','c4410000-0000-4000-8000-000000000002',
   '00000000-0000-0000-0000-000000000001','home','P4.1 COD Customer','9000000442',
   'P4.1 COD address','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
   subtotal_paise,discount_paise,total_paise,delivery_fee_paise,
   duration_days,payment_verified_at,cod_activated_at,address_snapshot)
VALUES
  ('c4410000-0000-4000-8000-000000000020','P41-SUB-001','c4410000-0000-4000-8000-000000000001',
   'c4410000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','7_day','active',
   (SELECT delivery_date FROM p41_context),
   (SELECT delivery_date FROM p41_context) + 6,
   (SELECT delivery_date FROM p41_context),false,
   28700,0,28700,0,7,pg_catalog.now(),NULL,
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses AS a
    WHERE a.id='c4410000-0000-4000-8000-000000000010'));

SELECT extensions.ok(
  (SELECT address_snapshot->>'recipient_name'='P4.1 Subscription Customer'
          AND address_snapshot->>'pincode'='700046'
   FROM public.subscriptions
   WHERE id='c4410000-0000-4000-8000-000000000020'),
  'subscription fixture carries the immutable checkout-time address snapshot required for delivery generation'
);

INSERT INTO public.subscription_items
  (subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
   price_per_delivery_paise,delivery_fee_per_delivery_paise,
   product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
VALUES
  ('c4410000-0000-4000-8000-000000000020','milk-cow-500ml','healthy-haryana','cow',1,0.5,
   4100,0,'Cow Milk','Cow Milk 500 ml','Healthy Haryana',28700);

INSERT INTO public.payments
  (subscription_id,amount_paise,currency,gateway,gateway_payment_id,status,method)
VALUES
  ('c4410000-0000-4000-8000-000000000020',28700,'INR','razorpay','p41-test-capture','captured','upi');

INSERT INTO public.inventory
  (product_variant_id,service_area_id,available_stock,reserved_stock,safety_stock)
VALUES
  ('milk-cow-500ml','00000000-0000-0000-0000-000000000001',10,2,1),
  ('ghee-red-cow-200ml','00000000-0000-0000-0000-000000000001',5,0,0)
ON CONFLICT (product_variant_id,service_area_id) DO UPDATE
SET available_stock=EXCLUDED.available_stock,
    reserved_stock=EXCLUDED.reserved_stock,
    safety_stock=EXCLUDED.safety_stock;

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.inventory
   WHERE product_variant_id IN ('milk-cow-500ml','ghee-red-cow-200ml')
     AND service_area_id='00000000-0000-0000-0000-000000000001'),
  2,
  'physical inventory fixtures exist for the milk and non-milk SKUs'
);

SELECT set_config('request.jwt.claim.role','service_role',true);
SELECT set_config('request.jwt.claims','{"role":"service_role"}',true);

SELECT extensions.is(
  (SELECT generated_count FROM public.generate_subscription_deliveries(
    (SELECT delivery_date FROM p41_context)
  )),
  1,
  'service-role subscription generation creates exactly one delivery'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1
    FROM public.subscription_deliveries d
    JOIN public.orders o ON o.id=d.order_id
    WHERE d.subscription_id='c4410000-0000-4000-8000-000000000020'
      AND d.delivery_date=(SELECT delivery_date FROM p41_context)
      AND o.subscription_id=d.subscription_id
      AND o.subscription_delivery_id=d.id
  ),
  'subscription generation creates linked delivery and order snapshots'
);

SELECT extensions.is(
  (SELECT o.payment_status::text || '/' || o.payment_method
   FROM public.orders o
   WHERE o.subscription_id='c4410000-0000-4000-8000-000000000020'
   ORDER BY o.created_at DESC
   LIMIT 1),
  'captured/online',
  'prepaid subscription order is captured without a per-delivery COD receivable'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM public.order_items oi
   JOIN public.orders o ON o.id=oi.order_id
   WHERE o.subscription_id='c4410000-0000-4000-8000-000000000020'
     AND oi.product_variant_id='milk-cow-500ml'
     AND oi.milk_type='cow'),
  1,
  'subscription order retains its centrally supplied milk item snapshot'
);

SELECT extensions.is(
  (SELECT available_stock FROM public.inventory
   WHERE product_variant_id='milk-cow-500ml'
     AND service_area_id='00000000-0000-0000-0000-000000000001'),
  10,
  'subscription generation leaves milk available stock unchanged'
);

SELECT extensions.is(
  (SELECT reserved_stock FROM public.inventory
   WHERE product_variant_id='milk-cow-500ml'
     AND service_area_id='00000000-0000-0000-0000-000000000001'),
  2,
  'subscription generation leaves milk reserved stock unchanged'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM public.inventory_movements m
   JOIN public.orders o ON o.id::text=m.reference_id
   WHERE o.subscription_id='c4410000-0000-4000-8000-000000000020'),
  0,
  'subscription generation writes no physical inventory reservation movement'
);

INSERT INTO public.carts (id,customer_id,status)
VALUES ('c4410000-0000-4000-8000-000000000030','c4410000-0000-4000-8000-000000000002','active');

INSERT INTO public.cart_items
  (cart_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,unit_price_paise,delivery_fee_paise)
VALUES
  ('c4410000-0000-4000-8000-000000000030','ghee-red-cow-200ml',NULL,NULL,1,NULL,
   (SELECT final_price_paise FROM public.product_variants WHERE id='ghee-red-cow-200ml'),0);

INSERT INTO public.cart_items
  (cart_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,unit_price_paise,delivery_fee_paise)
SELECT 'c4410000-0000-4000-8000-000000000030','milk-cow-500ml','healthy-haryana','cow',1,0.5,
       vp.price_per_delivery_paise,vp.delivery_fee_paise
FROM public.vendor_prices vp
WHERE vp.vendor_id='healthy-haryana'
  AND vp.product_variant_id='milk-cow-500ml'
  AND vp.milk_type='cow'
  AND vp.is_current
  AND vp.effective_to IS NULL
  AND vp.effective_from<=pg_catalog.now()
LIMIT 1;

SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','c4410000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c4410000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DO $cod$
BEGIN
  PERFORM public.create_cod_order(
    'c4410000-0000-4000-8000-000000000011'::uuid,
    '00000000-0000-0000-0000-000000000011'::uuid,
    (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
    'c4410000-0000-4000-8000-000000000040'::uuid,
    NULL
  );
END
$cod$;
RESET ROLE;

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.orders
   WHERE customer_id='c4410000-0000-4000-8000-000000000002'
     AND idempotency_key='c4410000-0000-4000-8000-000000000040'),
  1,
  'mixed milk and non-milk COD checkout creates exactly one order'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM public.order_items oi
   JOIN public.orders o ON o.id=oi.order_id
   WHERE o.customer_id='c4410000-0000-4000-8000-000000000002'
     AND o.idempotency_key='c4410000-0000-4000-8000-000000000040'
     AND oi.product_variant_id IN ('ghee-red-cow-200ml','milk-cow-500ml')),
  2,
  'COD order retains both milk and non-milk line snapshots'
);

SELECT extensions.is(
  (SELECT reserved_stock FROM public.inventory
   WHERE product_variant_id='ghee-red-cow-200ml'
     AND service_area_id='00000000-0000-0000-0000-000000000001'),
  1,
  'COD checkout reserves physical stock for the non-milk line'
);

SELECT extensions.is(
  (SELECT reserved_stock FROM public.inventory
   WHERE product_variant_id='milk-cow-500ml'
     AND service_area_id='00000000-0000-0000-0000-000000000001'),
  2,
  'COD checkout does not reserve physical stock for the milk line'
);

SELECT extensions.is(
  (SELECT count(*)::integer
   FROM public.inventory_movements m
   JOIN public.inventory i ON i.id=m.inventory_id
   JOIN public.orders o ON o.id::text=m.reference_id
   WHERE o.customer_id='c4410000-0000-4000-8000-000000000002'
     AND o.idempotency_key='c4410000-0000-4000-8000-000000000040'
     AND i.product_variant_id='milk-cow-500ml'),
  0,
  'COD checkout writes no reservation movement against milk inventory'
);


SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.fail_subscription_delivery(uuid,text)'::regprocedure
  ), 'v_released=0 AND (') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.fail_subscription_delivery(uuid,text)'::regprocedure
  ), 'oi.milk_type IS NULL') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.fail_subscription_delivery(uuid,text)'::regprocedure
  ), 'IF v_released=0 THEN RAISE EXCEPTION') = 0,
  'failed delivery releases legacy reservations when present and permits zero release only for non-empty centrally supplied milk orders'
);


SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.complete_subscription_delivery(uuid)'::regprocedure
  ), 'Centrally supplied milk subscription must not have physical inventory reservations') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.complete_subscription_delivery(uuid)'::regprocedure
  ), 'Centrally supplied milk subscription must not have physical inventory reservations')
    < pg_catalog.strpos(pg_catalog.pg_get_functiondef(
      'private.complete_subscription_delivery(uuid)'::regprocedure
    ), 'FOR v_inv IN'),
  'subscription completion rejects legacy milk reservation movements before entering the inventory-consumption loop'
);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.fail_subscription_delivery(uuid,text)'::regprocedure
  ), 'Centrally supplied milk subscription must not have physical inventory reservations') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.fail_subscription_delivery(uuid,text)'::regprocedure
  ), 'Centrally supplied milk subscription must not have physical inventory reservations')
    < pg_catalog.strpos(pg_catalog.pg_get_functiondef(
      'private.fail_subscription_delivery(uuid,text)'::regprocedure
    ), 'FOR v_inv IN'),
  'failed delivery rejects legacy milk reservation movements before entering the inventory-release loop'
);

SELECT * FROM extensions.finish();
ROLLBACK;
