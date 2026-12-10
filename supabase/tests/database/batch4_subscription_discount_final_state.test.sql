-- Batch 4 (D2): committed subscription discount must match billing model.
-- Statement-time CHECK still permits legacy+8000 transiently because the
-- trusted activation trigger flips billing_model later in the same
-- transaction; the deferred trigger rejects it if the transaction commits
-- still on the legacy model. SET CONSTRAINTS ALL IMMEDIATE forces the check.
BEGIN;
SELECT extensions.plan(5);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4100000-0000-4000-8000-000000000001','authenticated','authenticated',
   'batch4-discount@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
 ('b4100000-0000-4000-8000-000000000002','b4100000-0000-4000-8000-000000000001',
  '00000000-0000-0000-0000-000000000001','home','Batch 4 Discount','9000000041',
  '41 Test Road','Kolkata','West Bengal','700041',true);

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.subscriptions'::regclass
      AND tgname='trg_subscription_discount_final_state'
      AND tgdeferrable
      AND NOT tgisinternal
  ),
  'deferred subscription discount final-state trigger exists'
);

SELECT extensions.throws_ok(
  $$DO $do$
    BEGIN
      EXECUTE 'SET CONSTRAINTS ALL DEFERRED';
      INSERT INTO public.subscriptions(
        subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
        plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
        subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,cod_activated_at,
        address_snapshot,delivery_slot_snapshot,billing_model
      ) VALUES(
        'DBY-B4-D01','b4100000-0000-4000-8000-000000000001','b4100000-0000-4000-8000-000000000002',
        '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
        '30_day','active','2026-12-20','2027-01-18','2026-12-20',FALSE,
        100000,8000,92000,30,'b4100000-0000-4000-8000-000000000101',pg_catalog.now(),
        '{}'::jsonb,'{}'::jsonb,'legacy_per_delivery');
      EXECUTE 'SET CONSTRAINTS ALL IMMEDIATE';
    END
  $do$;$$,
  '23514',NULL,
  'legacy 30-day subscription cannot commit with the 8000 prepaid discount'
);

SELECT extensions.lives_ok(
  $$DO $do$
    BEGIN
      EXECUTE 'SET CONSTRAINTS ALL DEFERRED';
      INSERT INTO public.subscriptions(
        subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
        plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
        subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,cod_activated_at,
        address_snapshot,delivery_slot_snapshot,billing_model
      ) VALUES(
        'DBY-B4-D02','b4100000-0000-4000-8000-000000000001','b4100000-0000-4000-8000-000000000002',
        '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
        '30_day','active','2026-12-20','2027-01-18','2026-12-20',FALSE,
        100000,6000,94000,30,'b4100000-0000-4000-8000-000000000102',pg_catalog.now(),
        '{}'::jsonb,'{}'::jsonb,'legacy_per_delivery');
      EXECUTE 'SET CONSTRAINTS ALL IMMEDIATE';
    END
  $do$;$$,
  'legacy 30-day subscription commits with the historical 6000 discount'
);

SELECT extensions.lives_ok(
  $$DO $do$
    BEGIN
      EXECUTE 'SET CONSTRAINTS ALL DEFERRED';
      INSERT INTO public.subscriptions(
        subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
        plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
        subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,cod_activated_at,
        address_snapshot,delivery_slot_snapshot,billing_model
      ) VALUES(
        'DBY-B4-D03','b4100000-0000-4000-8000-000000000001','b4100000-0000-4000-8000-000000000002',
        '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
        '30_day','active','2026-12-20','2027-01-18','2026-12-20',FALSE,
        100000,8000,92000,30,'b4100000-0000-4000-8000-000000000103',pg_catalog.now(),
        '{}'::jsonb,'{}'::jsonb,'prepaid_package_cod');
      EXECUTE 'SET CONSTRAINTS ALL IMMEDIATE';
    END
  $do$;$$,
  'prepaid 30-day subscription commits with the 8000 package discount'
);

SELECT extensions.throws_ok(
  $$DO $do$
    BEGIN
      EXECUTE 'SET CONSTRAINTS ALL DEFERRED';
      INSERT INTO public.subscriptions(
        subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
        plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
        subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,cod_activated_at,
        address_snapshot,delivery_slot_snapshot,billing_model
      ) VALUES(
        'DBY-B4-D04','b4100000-0000-4000-8000-000000000001','b4100000-0000-4000-8000-000000000002',
        '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
        '30_day','active','2026-12-20','2027-01-18','2026-12-20',FALSE,
        100000,6000,94000,30,'b4100000-0000-4000-8000-000000000104',pg_catalog.now(),
        '{}'::jsonb,'{}'::jsonb,'prepaid_package_cod');
      EXECUTE 'SET CONSTRAINTS ALL IMMEDIATE';
    END
  $do$;$$,
  '23514',NULL,
  'prepaid 30-day subscription cannot commit with the legacy 6000 discount'
);

SELECT * FROM extensions.finish();
ROLLBACK;
