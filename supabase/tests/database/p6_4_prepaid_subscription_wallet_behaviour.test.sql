-- P6.4 behavior regression: prepaid package COD, cancelled-day refund and wallet credit.
-- All synthetic Auth/database rows are rolled back at the end.
BEGIN;
SELECT extensions.plan(49);

CREATE TEMP TABLE p6_4_context ON COMMIT DROP AS
SELECT (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1 AS first_delivery_date;
SELECT pg_catalog.set_config('test.p6_4_first_delivery_date',first_delivery_date::text,true)
FROM p6_4_context;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('e6400000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p6-4-customer@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P6.4 Customer"}'::jsonb),
  ('e6400000-0000-4000-8000-000000000002','authenticated','authenticated',
   'Dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P6.4 Primary Admin"}'::jsonb),
  ('e6400000-0000-4000-8000-000000000003','authenticated','authenticated',
   'p6-4-30day-customer@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P6.4 30-day Customer"}'::jsonb);

UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='e6400000-0000-4000-8000-000000000002';

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('e6400000-0000-4000-8000-000000000010','e6400000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P6.4 Customer','9000000640',
   'P6.4 Refund Test Road','Kolkata','West Bengal','700046',true),
  ('e6400000-0000-4000-8000-000000000011','e6400000-0000-4000-8000-000000000003',
   '00000000-0000-0000-0000-000000000001','home','P6.4 30-day Customer','9000000643',
   'P6.4 30-day Allocation Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   payment_verified_at,cod_activated_at,address_snapshot)
VALUES
  ('e6400000-0000-4000-8000-000000000020','P6-4-PREPAID-BEHAVIOUR',
   'e6400000-0000-4000-8000-000000000001','e6400000-0000-4000-8000-000000000010',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',
   current_setting('test.p6_4_first_delivery_date')::date,
   current_setting('test.p6_4_first_delivery_date')::date+6,
   current_setting('test.p6_4_first_delivery_date')::date,false,
   56000,0,56000,0,7,'e6400000-0000-4000-8000-000000000030',
   NULL,pg_catalog.now(),
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='e6400000-0000-4000-8000-000000000010'));

INSERT INTO public.subscription_items
  (subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
   price_per_delivery_paise,delivery_fee_per_delivery_paise,
   product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
VALUES
  ('e6400000-0000-4000-8000-000000000020','milk-cow-500ml','healthy-haryana','cow',
   1,0.5,8000,0,'Cow Milk','Cow Milk 500 ml','Healthy Haryana',8000);

INSERT INTO public.payments
  (subscription_id,amount_paise,currency,gateway,gateway_payment_id,status,method)
VALUES
  ('e6400000-0000-4000-8000-000000000020',56000,'INR','cod',NULL,'pending','cod');

-- The trusted checkout audit event activates the prepaid billing model and freezes 7 allocations.
INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
VALUES
  ('e6400000-0000-4000-8000-000000000001','subscription.cod.activated','subscriptions',
   'e6400000-0000-4000-8000-000000000020','{}'::jsonb,
   '{"payment_mode":"cod"}'::jsonb);

SELECT extensions.is(
  (SELECT billing_model FROM public.subscriptions WHERE id='e6400000-0000-4000-8000-000000000020'),
  'prepaid_package_cod',
  'trusted COD checkout activates prepaid package billing'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020'),
  7,
  'checkout freezes one allocation for each package delivery day'
);
SELECT extensions.is(
  (SELECT sum(allocated_amount_paise)::integer FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020'),
  56000,
  'integer daily allocations sum exactly to the upfront package amount'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.payments
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020' AND order_id IS NOT NULL),
  0,
  'prepaid subscription starts with one package receivable and no daily payment rows'
);

-- A second new subscription proves deterministic 30-day discount remainder handling.
INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   payment_verified_at,cod_activated_at,address_snapshot)
VALUES
  ('e6400000-0000-4000-8000-000000000021','P6-4-30DAY-ALLOCATION',
   'e6400000-0000-4000-8000-000000000003','e6400000-0000-4000-8000-000000000011',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '30_day','active',
   current_setting('test.p6_4_first_delivery_date')::date+10,
   current_setting('test.p6_4_first_delivery_date')::date+39,
   current_setting('test.p6_4_first_delivery_date')::date+10,false,
   18003,8000,10003,0,30,'e6400000-0000-4000-8000-000000000031',
   NULL,pg_catalog.now(),
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='e6400000-0000-4000-8000-000000000011'));
INSERT INTO public.payments
  (subscription_id,amount_paise,currency,gateway,gateway_payment_id,status,method)
VALUES
  ('e6400000-0000-4000-8000-000000000021',10003,'INR','cod',NULL,'pending','cod');
INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
VALUES
  ('e6400000-0000-4000-8000-000000000003','subscription.cod.activated','subscriptions',
   'e6400000-0000-4000-8000-000000000021','{}'::jsonb,'{"payment_mode":"cod"}'::jsonb);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000021'),
  30,
  '30-day prepaid package freezes exactly 30 daily allocations'
);
SELECT extensions.is(
  (SELECT sum(allocated_amount_paise)::integer FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000021'),
  10003,
  '30-day daily allocation sum exactly matches the frozen package total'
);
SELECT extensions.is(
  (SELECT allocated_amount_paise FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000021'
   ORDER BY delivery_date LIMIT 1),
  334,
  '30-day remainder paise are deterministically assigned to the earliest days'
);
SELECT extensions.is(
  (SELECT allocated_amount_paise FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000021'
   ORDER BY delivery_date OFFSET 13 LIMIT 1),
  333,
  '30-day allocation stops adding remainder after the first 13 days'
);

-- First actual delivery is out for delivery; package cash may now be collected.
INSERT INTO public.subscription_deliveries
  (id,subscription_id,delivery_date,delivery_slot_id,status,assigned_staff_id,subtotal_paise,
   delivery_fee_paise,discount_paise,total_paise)
VALUES
  ('e6400000-0000-4000-8000-000000000040',
   'e6400000-0000-4000-8000-000000000020',
   current_setting('test.p6_4_first_delivery_date')::date,
   '00000000-0000-0000-0000-000000000011','out_for_delivery',
   'e6400000-0000-4000-8000-000000000001',8000,0,0,8000);

SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.throws_ok(
  $$SELECT * FROM public.record_primary_admin_subscription_package_collection(
    'e6400000-0000-4000-8000-000000000020','e6400000-0000-4000-8000-000000000050',NULL,NULL)$$,
  '42501',NULL,
  'customer cannot record Primary Admin package cash collection'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.skip_subscription_delivery(
    'e6400000-0000-4000-8000-000000000020',
    current_setting('test.p6_4_first_delivery_date')::date+1,
    'Customer skipped a future day','e6400000-0000-4000-8000-000000000060')),
  false,
  'customer can skip an eligible future package day'
);
SELECT extensions.is(
  (SELECT status FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020'
     AND delivery_date=current_setting('test.p6_4_first_delivery_date')::date+1),
  'cancelled',
  'skipped delivery day becomes refundable without changing later scheduled days'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.request_subscription_refund(
    'e6400000-0000-4000-8000-000000000020',8000,'Skipped day refund',
    'e6400000-0000-4000-8000-000000000061')$$,
  '23514',NULL,
  'refund request is rejected until the full package COD cash is verified'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT was_replayed FROM public.record_primary_admin_subscription_package_collection(
    'e6400000-0000-4000-8000-000000000020',
    'e6400000-0000-4000-8000-000000000050','P6.4-RECEIPT','Full package COD')),
  false,
  'Primary Admin records the full package cash exactly once on first actual delivery'
);
SELECT extensions.is(
  (SELECT status::text FROM public.payments
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020' AND order_id IS NULL),
  'captured',
  'package COD payment becomes captured only after Admin collection'
);
SELECT extensions.is(
  (SELECT amount_collected_paise FROM public.subscription_package_cash_collections
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020'),
  56000,
  'package collection ledger stores the full authoritative package amount'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.record_primary_admin_subscription_package_collection(
    'e6400000-0000-4000-8000-000000000020',
    'e6400000-0000-4000-8000-000000000050','P6.4-RECEIPT','Full package COD')),
  true,
  'repeating the same package collection idempotency key does not collect twice'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
CREATE TEMP TABLE p6_4_refund_request ON COMMIT DROP AS
SELECT * FROM public.request_subscription_refund(
  'e6400000-0000-4000-8000-000000000020',8000,'Skipped day refund',
  'e6400000-0000-4000-8000-000000000062');
SELECT extensions.is(
  (SELECT status FROM p6_4_refund_request),
  'pending',
  'customer can request a refund for the cancelled day after package cash verification'
);
SELECT extensions.is(
  (SELECT eligible_amount_paise FROM p6_4_refund_request),
  8000,
  'refund eligibility is capped at the exact unused day allocation'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.request_subscription_refund(
    'e6400000-0000-4000-8000-000000000020',8000,'Skipped day refund',
    'e6400000-0000-4000-8000-000000000062')),
  true,
  'replaying the same refund request key returns the original pending request'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.request_subscription_refund(
    'e6400000-0000-4000-8000-000000000020',7000,'Conflicting refund amount',
    'e6400000-0000-4000-8000-000000000062')$$,
  '23505',NULL,
  'reusing a refund idempotency key with a different amount is rejected'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT status FROM public.review_subscription_refund(
    (SELECT refund_request_id FROM p6_4_refund_request),'approve','Unused day verified')),
  'approved',
  'Primary Admin approval transitions the refund request to approved'
);
SELECT extensions.is(
  (SELECT balance_paise FROM public.customer_wallet_accounts
   WHERE customer_id='e6400000-0000-4000-8000-000000000001'),
  8000::bigint,
  'approval credits the exact unused day value to the customer wallet'
);
SELECT extensions.is(
  (SELECT refunded_amount_paise FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020'
     AND delivery_date=current_setting('test.p6_4_first_delivery_date')::date+1),
  8000,
  'approved wallet refund is recorded against the exact cancelled day allocation'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions
   WHERE customer_id='e6400000-0000-4000-8000-000000000001'
     AND direction='credit' AND source_type='subscription_refund'),
  1,
  'one immutable wallet credit ledger entry is created for the approved refund'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.review_subscription_refund(
    (SELECT refund_request_id FROM p6_4_refund_request),'approve','Repeat approval')),
  true,
  'replaying an approved refund decision does not create a second wallet credit'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.review_subscription_refund(
    (SELECT refund_request_id FROM p6_4_refund_request),'reject','Conflicting decision')$$,
  '23514',NULL,
  'an approved refund cannot be changed to rejected'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.payments
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020' AND order_id IS NOT NULL),
  0,
  'package settlement does not create per-delivery COD receivables'
);
RESET ROLE;

-- Rejection must be auditable and release the pending allocation reservation
-- without changing the customer's wallet balance.
SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT was_replayed FROM public.skip_subscription_delivery(
    'e6400000-0000-4000-8000-000000000020',
    current_setting('test.p6_4_first_delivery_date')::date+2,
    'Customer skipped another future day','e6400000-0000-4000-8000-000000000063')),
  false,
  'customer can skip a second future package day for rejection-path coverage'
);
CREATE TEMP TABLE p6_4_rejected_refund_request ON COMMIT DROP AS
SELECT * FROM public.request_subscription_refund(
  'e6400000-0000-4000-8000-000000000020',8000,'Second skipped day refund',
  'e6400000-0000-4000-8000-000000000064');
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT status FROM public.review_subscription_refund(
    (SELECT refund_request_id FROM p6_4_rejected_refund_request),'reject','Evidence did not support this request')),
  'rejected',
  'Primary Admin rejection transitions the refund request to rejected'
);
SELECT extensions.is(
  (SELECT balance_paise FROM public.customer_wallet_accounts
   WHERE customer_id='e6400000-0000-4000-8000-000000000001'),
  8000::bigint,
  'rejected refund does not credit the customer wallet'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.audit_logs
   WHERE action='subscription.refund.rejected'
     AND record_id=(SELECT refund_request_id::text FROM p6_4_rejected_refund_request)),
  1,
  'Primary Admin refund rejection is recorded in the audit log'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.review_subscription_refund(
    (SELECT refund_request_id FROM p6_4_rejected_refund_request),'reject','Repeat rejection')),
  true,
  'replaying a rejected refund decision does not create another audit decision'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.review_subscription_refund(
    (SELECT refund_request_id FROM p6_4_rejected_refund_request),'approve','Conflicting decision')$$,
  '23514',NULL,
  'a rejected refund cannot later be approved'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE service_role;
UPDATE public.subscription_deliveries
SET status='delivered',delivered_at=now()
WHERE id='e6400000-0000-4000-8000-000000000040';
RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT subscription_status::text FROM public.cancel_subscription(
    'e6400000-0000-4000-8000-000000000020','Cancel remaining package days')),
  'cancelled',
  'customer can cancel remaining subscription days'
);
SELECT extensions.is(
  (SELECT status FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020'
     AND delivery_date=current_setting('test.p6_4_first_delivery_date')::date),
  'delivered',
  'an already delivered package day remains consumed and is not marked refundable by full cancellation'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_day_allocations
   WHERE subscription_id='e6400000-0000-4000-8000-000000000020'
     AND delivery_date>=current_setting('test.p6_4_first_delivery_date')::date+2
     AND status='cancelled'),
  5,
  'all remaining undelivered package days become eligible after full cancellation'
);


RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT subscription_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  2::bigint,
  'subscription created cohort counts each subscription once'
);
SELECT extensions.is(
  (SELECT active_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  1::bigint,
  'subscription status snapshot reports the remaining active package'
);
SELECT extensions.is(
  (SELECT cancelled_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  1::bigint,
  'subscription status snapshot reports the cancelled package'
);
SELECT extensions.is(
  (SELECT prepaid_subscription_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  2::bigint,
  'new prepaid package subscriptions are separated from legacy billing'
);
SELECT extensions.is(
  (SELECT legacy_subscription_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  0::bigint,
  'legacy per-delivery subscriptions are not counted as prepaid packages'
);
SELECT extensions.is(
  (SELECT package_cod_collection_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  1::bigint,
  'package COD collection is counted once per collected subscription'
);
SELECT extensions.is(
  (SELECT package_cod_collected_paise FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  56000::bigint,
  'package COD amount comes from the authoritative full-package cash collection'
);
SELECT extensions.is(
  (SELECT delivery_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  1::bigint,
  'delivery outcomes count subscription delivery rows, not parent subscriptions'
);
SELECT extensions.is(
  (SELECT delivered_delivery_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  1::bigint,
  'delivery outcome uses the delivery business date and final delivery status'
);
SELECT extensions.is(
  (SELECT wallet_refund_credit_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  1::bigint,
  'approved subscription refunds count only persisted wallet credit ledger entries'
);
SELECT extensions.is(
  (SELECT wallet_refund_credit_paise FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)),
  8000::bigint,
  'wallet refund amount is a non-withdrawable credit, not cash paid out'
);
SELECT extensions.is(
  (SELECT subscription_count FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,
    '00000000-0000-0000-0000-000000000099',NULL)),
  0::bigint,
  'service-area filter is applied consistently to subscription cohorts'
);

RESET ROLE;
SELECT pg_catalog.set_config('request.jwt.claim.sub','e6400000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims',
  '{"sub":"e6400000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $pgtap$SELECT * FROM public.get_admin_reporting_subscription_summary(
    (now() AT TIME ZONE 'Asia/Kolkata')::date,
    (now() AT TIME ZONE 'Asia/Kolkata')::date+1,NULL,NULL)$pgtap$,
  '42501',
  'Only Primary Admin can view subscription reporting summaries',
  'ordinary customer cannot read subscription reporting aggregates'
);

RESET ROLE;
SELECT * FROM extensions.finish();
ROLLBACK;
