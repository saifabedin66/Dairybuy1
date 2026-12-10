-- P4.7 behavior: one-time COD orders for centrally supplied milk do not
-- require physical inventory reservation evidence for cancellation or delivery.
-- Physical grocery lines must continue to require their reservation ledger.
BEGIN;
SELECT extensions.plan(14);

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.cancel_customer_cod_order(uuid)'::regprocedure
  ), 'oi.milk_type IS NULL') > 0,
  'customer cancellation skips reservation evidence only for non-empty all-milk orders'
);
SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.transition_one_time_cod_order(uuid,public.order_status_enum,text)'::regprocedure
  ), 'v_settled_rows = 0 AND (') > 0
  AND pg_catalog.strpos(pg_catalog.pg_get_functiondef(
    'private.transition_one_time_cod_order(uuid,public.order_status_enum,text)'::regprocedure
  ), 'oi.milk_type IS NULL') > 0,
  'delivery completion permits zero reservations only for non-empty all-milk orders'
);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('e7470000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p4-7-milk-customer@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

DO $admin$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.users WHERE pg_catalog.lower(email)='dairybuy@gmail.com'
  ) THEN
    INSERT INTO auth.users
      (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
    VALUES
      ('e7470000-0000-4000-8000-000000000002','authenticated','authenticated',
       'dairybuy@gmail.com','',pg_catalog.now(),
       '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  SELECT id, 'admin'
  FROM auth.users
  WHERE pg_catalog.lower(email)='dairybuy@gmail.com'
  ORDER BY created_at
  LIMIT 1
  ON CONFLICT (user_id, role) DO NOTHING;
END
$admin$;

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('e7470000-0000-4000-8000-000000000010','e7470000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P4.7 Milk Customer','9000000747',
   'P4.7 milk lifecycle test address','Kolkata','West Bengal','700046',true);

INSERT INTO public.orders
  (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,order_type,status,
   subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,delivery_date)
VALUES
  ('e7470000-0000-4000-8000-000000000020','e7470000-0000-4000-8000-000000000001',
   'e7470000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','one_time','pending_confirmation',
   4100,0,4100,'pending','cod',(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date+1),
  ('e7470000-0000-4000-8000-000000000021','e7470000-0000-4000-8000-000000000001',
   'e7470000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','one_time','out_for_delivery',
   4100,0,4100,'pending','cod',(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date+1),
  ('e7470000-0000-4000-8000-000000000022','e7470000-0000-4000-8000-000000000001',
   'e7470000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','one_time','out_for_delivery',
   4100,0,4100,'pending','cod',(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date+1),
  ('e7470000-0000-4000-8000-000000000023','e7470000-0000-4000-8000-000000000001',
   'e7470000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','one_time','pending_confirmation',
   10000,0,10000,'pending','cod',(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date+1),
  ('e7470000-0000-4000-8000-000000000024','e7470000-0000-4000-8000-000000000001',
   'e7470000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','one_time','out_for_delivery',
   10000,0,10000,'pending','cod',(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date+1),
  ('e7470000-0000-4000-8000-000000000025','e7470000-0000-4000-8000-000000000001',
   'e7470000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','one_time','out_for_delivery',
   4100,0,4100,'pending','cod',(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date+1);

INSERT INTO public.order_items
  (order_id,product_variant_id,vendor_id,milk_type,quantity,unit_price_paise,
   total_price_paise,quantity_litres,product_name_snapshot,variant_name_snapshot,
   vendor_name_snapshot,delivery_fee_paise)
VALUES
  ('e7470000-0000-4000-8000-000000000020','milk-cow-500ml','healthy-haryana','cow',1,4100,
   4100,0.5,'Cow Milk','Cow Milk 500 ml','Healthy Haryana',0),
  ('e7470000-0000-4000-8000-000000000021','milk-cow-500ml','healthy-haryana','cow',1,4100,
   4100,0.5,'Cow Milk','Cow Milk 500 ml','Healthy Haryana',0),
  ('e7470000-0000-4000-8000-000000000022','milk-cow-500ml','healthy-haryana','cow',1,4100,
   4100,0.5,'Cow Milk','Cow Milk 500 ml','Healthy Haryana',0),
  ('e7470000-0000-4000-8000-000000000023','ghee-red-cow-200ml',NULL,NULL,1,10000,
   10000,NULL,'Ghee','Red Cow Ghee 200 ml','Dairybuy',0),
  ('e7470000-0000-4000-8000-000000000024','ghee-red-cow-200ml',NULL,NULL,1,10000,
   10000,NULL,'Ghee','Red Cow Ghee 200 ml','Dairybuy',0),
  ('e7470000-0000-4000-8000-000000000025','milk-cow-500ml','healthy-haryana','cow',1,4100,
   4100,0.5,'Cow Milk','Cow Milk 500 ml','Healthy Haryana',0);

-- Milk-only customer cancellation succeeds without any physical reservation.
SELECT set_config('request.jwt.claim.sub','e7470000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e7470000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT resulting_status::text FROM public.cancel_customer_cod_order(
    'e7470000-0000-4000-8000-000000000020')),
  'cancelled',
  'customer can cancel a milk-only one-time COD order without inventory movements'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT status::text FROM public.orders WHERE id='e7470000-0000-4000-8000-000000000020'),
  'cancelled',
  'milk-only cancellation updates the order status'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.inventory_movements
   WHERE reference_id='e7470000-0000-4000-8000-000000000020'),
  0,
  'milk-only cancellation does not create physical inventory movements'
);

-- Milk-only customer delivery confirmation succeeds without inventory consumption.
SELECT set_config('request.jwt.claim.sub','e7470000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e7470000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT resulting_status::text FROM public.transition_one_time_cod_order(
    'e7470000-0000-4000-8000-000000000021','delivered',NULL)),
  'delivered',
  'customer can confirm delivery of a milk-only one-time COD order without inventory movements'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT status::text FROM public.orders WHERE id='e7470000-0000-4000-8000-000000000021'),
  'delivered',
  'milk-only customer delivery confirmation updates the order status'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.inventory_movements
   WHERE reference_id='e7470000-0000-4000-8000-000000000021'),
  0,
  'milk-only delivery does not create physical inventory movements'
);

-- Admin delivery of a centrally supplied milk order follows the same no-reservation rule.
SELECT set_config('request.jwt.claim.sub',
  (SELECT id::text FROM auth.users WHERE pg_catalog.lower(email)='dairybuy@gmail.com' ORDER BY created_at LIMIT 1),true);
SELECT set_config('request.jwt.claims',
  pg_catalog.jsonb_build_object(
    'sub',(SELECT id::text FROM auth.users WHERE pg_catalog.lower(email)='dairybuy@gmail.com' ORDER BY created_at LIMIT 1),
    'role','authenticated'
  )::text,true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT resulting_status::text FROM public.transition_one_time_cod_order(
    'e7470000-0000-4000-8000-000000000022','delivered',NULL)),
  'delivered',
  'Primary Admin can mark a milk-only COD order delivered without inventory movements'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.inventory_movements
   WHERE reference_id='e7470000-0000-4000-8000-000000000022'),
  0,
  'Admin milk-only delivery does not create physical inventory movements'
);

-- Physical grocery COD cancellation and delivery remain blocked without reservations.
SELECT set_config('request.jwt.claim.sub','e7470000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e7470000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT * FROM public.cancel_customer_cod_order('e7470000-0000-4000-8000-000000000023')$$,
  '23514', NULL,
  'physical grocery COD cancellation still requires reservation evidence'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.transition_one_time_cod_order('e7470000-0000-4000-8000-000000000024','delivered',NULL)$$,
  '23514', NULL,
  'physical grocery COD delivery still requires reservation settlement'
);
RESET ROLE;

-- A legacy physical reservation on a milk line fails closed instead of
-- silently mutating the physical stock ledger.
INSERT INTO public.inventory
  (product_variant_id,service_area_id,available_stock,reserved_stock,safety_stock)
VALUES
  ('milk-cow-500ml','00000000-0000-0000-0000-000000000001',10,1,0)
ON CONFLICT (product_variant_id,service_area_id) DO UPDATE
SET available_stock=10,reserved_stock=1,safety_stock=0;
INSERT INTO public.inventory_movements
  (inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT id,1,'order_reservation','e7470000-0000-4000-8000-000000000025',
  'P4.7 legacy milk reservation regression','e7470000-0000-4000-8000-000000000001'
FROM public.inventory
WHERE product_variant_id='milk-cow-500ml'
  AND service_area_id='00000000-0000-0000-0000-000000000001';

SELECT set_config('request.jwt.claim.sub','e7470000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e7470000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT * FROM public.transition_one_time_cod_order('e7470000-0000-4000-8000-000000000025','delivered',NULL)$$,
  '23514', NULL,
  'legacy milk reservation is rejected before delivery can mutate physical inventory'
);
RESET ROLE;
SELECT extensions.ok(
  (SELECT available_stock = 10 AND reserved_stock = 1
   FROM public.inventory
   WHERE product_variant_id='milk-cow-500ml'
     AND service_area_id='00000000-0000-0000-0000-000000000001') IS TRUE,
  'legacy milk reservation failure leaves available and reserved stock unchanged'
);

SELECT * FROM extensions.finish();
ROLLBACK;
