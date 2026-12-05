-- Disposable Playwright fixture: generate 51 same-date deliveries to exercise
-- stable 50-row Admin queue pagination and COD completion behavior.
BEGIN;

CREATE TEMP TABLE p5_admin_delivery_queue_context ON COMMIT DROP AS
SELECT (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 365 AS delivery_date;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('a6630000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p5-admin-queue@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,
   '{"full_name":"P5 Admin Queue"}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('a6630000-0000-4000-8000-000000000010','a6630000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P5 Admin Queue','9000000663',
   'P5 Admin Queue Test Road','Kolkata','West Bengal','700046',true);

DO $fixtures$
DECLARE
  v_date date := (SELECT delivery_date FROM p5_admin_delivery_queue_context);
  v_subscription_id uuid;
  v_index integer;
  v_generated integer;
BEGIN
  FOR v_index IN 1..51 LOOP
    v_subscription_id := pg_catalog.gen_random_uuid();
    INSERT INTO public.subscriptions
      (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
       plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
       discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
       payment_verified_at,cod_activated_at,address_snapshot)
    VALUES
      (v_subscription_id,'P5-ADMIN-QUEUE-'||pg_catalog.lpad(v_index::text,3,'0'),
       'a6630000-0000-4000-8000-000000000001','a6630000-0000-4000-8000-000000000010',
       '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
       '7_day','active',v_date,v_date+6,v_date,false,54600,0,54600,0,7,
       pg_catalog.gen_random_uuid(),NULL,pg_catalog.now(),
       (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
        WHERE a.id='a6630000-0000-4000-8000-000000000010'));

    INSERT INTO public.subscription_items
      (subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
       price_per_delivery_paise,delivery_fee_per_delivery_paise,
       product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
    VALUES
      (v_subscription_id,'milk-cow-1l','healthy-haryana','cow',1,1,7800,0,
       'Cow Milk','Cow Milk 1 L','Healthy Haryana',7800);

    INSERT INTO public.payments
      (subscription_id,amount_paise,currency,gateway,gateway_payment_id,status,method)
    VALUES
      (v_subscription_id,54600,'INR','cod',NULL,'pending','cod');
  END LOOP;

  PERFORM pg_catalog.set_config('request.jwt.claim.role','service_role',true);
  PERFORM pg_catalog.set_config('request.jwt.claims','{"role":"service_role"}',true);
  SELECT generated_count INTO v_generated
  FROM public.generate_subscription_deliveries(v_date);
  IF v_generated <> 51 THEN
    RAISE EXCEPTION 'Expected 51 generated queue fixture deliveries; found %',v_generated;
  END IF;
END
$fixtures$;

COMMIT;
