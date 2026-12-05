-- P5 behavior regression for customer subscription lifecycle transitions.
-- All synthetic Auth/database rows are rolled back at the end.
BEGIN;
SELECT extensions.plan(29);

CREATE TEMP TABLE p5_subscription_context ON COMMIT DROP AS
SELECT (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1 AS delivery_date;
SELECT pg_catalog.set_config('test.p5_delivery_date',delivery_date::text,true)
FROM p5_subscription_context;

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('a5500000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p5-lifecycle-a@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P5 Lifecycle A"}'::jsonb),
  ('a5500000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p5-lifecycle-b@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P5 Lifecycle B"}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('a5500000-0000-4000-8000-000000000010','a5500000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P5 Lifecycle A','9000000550',
   'P5 Lifecycle Test Road','Kolkata','West Bengal','700046',true),
  ('a5500000-0000-4000-8000-000000000011','a5500000-0000-4000-8000-000000000002',
   '00000000-0000-0000-0000-000000000001','home','P5 Lifecycle B','9000000551',
   'P5 Lifecycle Test Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,duration_days,idempotency_key,cod_activated_at,address_snapshot)
VALUES
  ('a5500000-0000-4000-8000-000000000020','P5-LIFECYCLE-A','a5500000-0000-4000-8000-000000000001',
   'a5500000-0000-4000-8000-000000000010','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','7_day','active',
   (SELECT delivery_date FROM p5_subscription_context),
   (SELECT delivery_date FROM p5_subscription_context)+6,
   (SELECT delivery_date FROM p5_subscription_context),false,70000,0,70000,7,
   'a5500000-0000-4000-8000-000000000030',pg_catalog.now(),
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='a5500000-0000-4000-8000-000000000010')),
  ('a5500000-0000-4000-8000-000000000021','P5-LIFECYCLE-B','a5500000-0000-4000-8000-000000000002',
   'a5500000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011','7_day','active',
   (SELECT delivery_date FROM p5_subscription_context),
   (SELECT delivery_date FROM p5_subscription_context)+6,
   (SELECT delivery_date FROM p5_subscription_context),false,70000,0,70000,7,
   'a5500000-0000-4000-8000-000000000031',pg_catalog.now(),
   (SELECT pg_catalog.to_jsonb(a) FROM public.customer_addresses a
    WHERE a.id='a5500000-0000-4000-8000-000000000011'));

SELECT extensions.ok(
  to_regprocedure('public.pause_subscription(uuid)') IS NOT NULL
  AND to_regprocedure('public.resume_subscription(uuid)') IS NOT NULL
  AND to_regprocedure('public.skip_subscription_delivery(uuid,date,text,uuid)') IS NOT NULL
  AND to_regprocedure('public.cancel_subscription(uuid,text)') IS NOT NULL
  AND to_regprocedure('public.change_subscription_item_vendor(uuid,uuid,character varying,date,uuid)') IS NOT NULL,
  'all customer lifecycle RPC wrappers are installed'
);

SELECT pg_catalog.set_config('request.jwt.claim.sub','a5500000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"a5500000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT was_replayed FROM public.pause_subscription('a5500000-0000-4000-8000-000000000020')),
  false,
  'first pause changes an active owned subscription'
);
SELECT extensions.is(
  (SELECT status::text FROM public.subscriptions WHERE id='a5500000-0000-4000-8000-000000000020'),
  'paused',
  'pause persists the paused status'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_lifecycle_events
   WHERE subscription_id='a5500000-0000-4000-8000-000000000020' AND event_type='paused'),
  1,
  'pause records one lifecycle event'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.pause_subscription('a5500000-0000-4000-8000-000000000020')),
  true,
  'repeated pause is an idempotent replay'
);
RESET ROLE;

-- Move the paused date back to represent two elapsed days without sleeping in CI.
UPDATE public.subscriptions SET paused_at=(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date-2
WHERE id='a5500000-0000-4000-8000-000000000020';
SELECT pg_catalog.set_config('request.jwt.claim.sub','a5500000-0000-4000-8000-000000000001',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"a5500000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT new_end_date FROM public.resume_subscription('a5500000-0000-4000-8000-000000000020')),
  current_setting('test.p5_delivery_date')::date+8,
  'resume extends the plan by the two elapsed paused days'
);
SELECT extensions.is(
  (SELECT status::text FROM public.subscriptions WHERE id='a5500000-0000-4000-8000-000000000020'),
  'active',
  'resume restores the active status'
);
SELECT extensions.is(
  (SELECT next_delivery_date FROM public.subscriptions WHERE id='a5500000-0000-4000-8000-000000000020'),
  current_setting('test.p5_delivery_date')::date+2,
  'resume moves the next delivery after the simulated pause interval'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_lifecycle_events
   WHERE subscription_id='a5500000-0000-4000-8000-000000000020' AND event_type='resumed'),
  1,
  'resume records one lifecycle event'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.resume_subscription('a5500000-0000-4000-8000-000000000020')),
  true,
  'repeated resume is an idempotent replay'
);

RESET ROLE;
INSERT INTO public.subscription_deliveries
  (id,subscription_id,delivery_date,delivery_slot_id,status,assigned_staff_id)
VALUES
  ('a5500000-0000-4000-8000-000000000050','a5500000-0000-4000-8000-000000000020',
   (SELECT delivery_date FROM p5_subscription_context)+4,
   '00000000-0000-0000-0000-000000000011','assigned','a5500000-0000-4000-8000-000000000001'),
  ('a5500000-0000-4000-8000-000000000051','a5500000-0000-4000-8000-000000000020',
   (SELECT delivery_date FROM p5_subscription_context)+5,
   '00000000-0000-0000-0000-000000000011','out_for_delivery','a5500000-0000-4000-8000-000000000001');
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT was_replayed FROM public.skip_subscription_delivery(
    'a5500000-0000-4000-8000-000000000020',current_setting('test.p5_delivery_date')::date+3,
    'P5 behavior test','a5500000-0000-4000-8000-000000000040')),
  false,
  'first future skip creates the requested skip record'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.skip_subscription_delivery(
    'a5500000-0000-4000-8000-000000000020',current_setting('test.p5_delivery_date')::date+3,
    'P5 behavior test','a5500000-0000-4000-8000-000000000040')),
  true,
  'repeating the same skip date and key is an idempotent replay'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_skip_records
   WHERE subscription_id='a5500000-0000-4000-8000-000000000020'),
  1,
  'skip replay persists only one skip record'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_lifecycle_events
   WHERE subscription_id='a5500000-0000-4000-8000-000000000020' AND event_type='delivery_skipped'),
  1,
  'skip replay records only one lifecycle event'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.skip_subscription_delivery(
    'a5500000-0000-4000-8000-000000000020',current_setting('test.p5_delivery_date')::date+3,
    'Conflicting request','a5500000-0000-4000-8000-000000000041')$$,
  '23505',NULL,
  'a different key cannot silently reuse a previously skipped date'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.skip_subscription_delivery(
    'a5500000-0000-4000-8000-000000000020',current_setting('test.p5_delivery_date')::date-2,
    NULL,'a5500000-0000-4000-8000-000000000042')$$,
  '23514',NULL,
  'past delivery dates cannot be skipped'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.skip_subscription_delivery(
    'a5500000-0000-4000-8000-000000000020',current_setting('test.p5_delivery_date')::date+9,
    NULL,'a5500000-0000-4000-8000-000000000043')$$,
  '23514',NULL,
  'dates beyond the resumed subscription end date cannot be skipped'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.skip_subscription_delivery(
    'a5500000-0000-4000-8000-000000000020',current_setting('test.p5_delivery_date')::date+4,
    NULL,'a5500000-0000-4000-8000-000000000044')$$,
  '23514',NULL,
  'an already-assigned delivery cannot be skipped'
);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.skip_subscription_delivery(
    'a5500000-0000-4000-8000-000000000020',current_setting('test.p5_delivery_date')::date+5,
    NULL,'a5500000-0000-4000-8000-000000000045')$$,
  '23514',NULL,
  'a delivery already out for delivery cannot be skipped'
);
RESET ROLE;

SELECT pg_catalog.set_config('request.jwt.claim.sub','a5500000-0000-4000-8000-000000000002',true);
SELECT pg_catalog.set_config('request.jwt.claims','{"sub":"a5500000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT * FROM public.pause_subscription('a5500000-0000-4000-8000-000000000020')$$,
  'P0002',NULL,
  'a customer cannot pause another customer subscription'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscriptions
   WHERE id='a5500000-0000-4000-8000-000000000020'),
  0,
  'a customer cannot read another customer subscription'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.cancel_subscription('a5500000-0000-4000-8000-000000000021','P5 behavior test')),
  false,
  'first cancellation changes an active owned subscription'
);
SELECT extensions.is(
  (SELECT status::text FROM public.subscriptions WHERE id='a5500000-0000-4000-8000-000000000021'),
  'cancelled',
  'cancellation persists the terminal status'
);
SELECT extensions.is(
  (SELECT next_delivery_date IS NULL FROM public.subscriptions WHERE id='a5500000-0000-4000-8000-000000000021'),
  true,
  'cancellation clears the next delivery date'
);
SELECT extensions.is(
  (SELECT was_replayed FROM public.cancel_subscription('a5500000-0000-4000-8000-000000000021','P5 behavior test')),
  true,
  'repeated cancellation is an idempotent replay'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.subscription_lifecycle_events
   WHERE subscription_id='a5500000-0000-4000-8000-000000000021' AND event_type='cancelled'),
  1,
  'cancellation replay records only one lifecycle event'
);
RESET ROLE;

SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.replace(pg_catalog.pg_get_functiondef(
    'private.pause_subscription(uuid)'::regprocedure),' ',''),
    'v_local_time>=v_slot.cancellation_deadline_time')>0
  AND pg_catalog.strpos(pg_catalog.replace(pg_catalog.pg_get_functiondef(
    'private.skip_subscription_delivery(uuid,date,text,uuid)'::regprocedure),' ',''),
    'v_local_time>=v_slot.cancellation_deadline_time')>0,
  'pause and skip remain blocked at or after the configured Kolkata cutoff'
);
SELECT extensions.ok(
  pg_catalog.strpos(pg_catalog.replace(pg_catalog.pg_get_functiondef(
    'private.cancel_subscription(uuid,text)'::regprocedure),' ',''),
    'v_local_time>v_slot.cancellation_deadline_time')>0,
  'subscription cancellation remains allowed exactly at the cutoff and blocks afterward'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.pause_subscription(uuid)','EXECUTE')
  AND NOT has_function_privilege('anon','public.pause_subscription(uuid)','EXECUTE'),
  'lifecycle RPCs require an authenticated caller and are unavailable to anon'
);

SELECT * FROM extensions.finish();
ROLLBACK;
