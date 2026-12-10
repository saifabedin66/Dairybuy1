-- Customer activity metadata allowlist and RLS regression tests.
-- Synthetic users/events are isolated and rolled back.
BEGIN;
SELECT extensions.plan(16);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('e7010000-0000-4000-8000-000000000001','authenticated','authenticated',
  'activity-customer-a@test.invalid','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
 ('e7010000-0000-4000-8000-000000000002','authenticated','authenticated',
  'activity-customer-b@test.invalid','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
 ('e7010000-0000-4000-8000-000000000003','authenticated','authenticated',
  'activity-admin@test.invalid','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

UPDATE public.user_roles
SET role='admin'::public.user_role_enum
WHERE user_id='e7010000-0000-4000-8000-000000000003';

SELECT extensions.ok(
  NOT has_table_privilege('anon','public.customer_activity_events','SELECT'),
  'anonymous role cannot read activity events'
);
SELECT extensions.ok(
  has_table_privilege('authenticated','public.customer_activity_events','INSERT')
  AND has_table_privilege('authenticated','public.customer_activity_events','SELECT')
  AND NOT has_table_privilege('authenticated','public.customer_activity_events','UPDATE')
  AND NOT has_table_privilege('authenticated','public.customer_activity_events','DELETE'),
  'authenticated role has only SELECT and INSERT table privileges'
);

INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
VALUES
 ('e7010000-0000-4000-8000-000000000001','sign_in','{"source":"server_auth_action"}'::jsonb),
 ('e7010000-0000-4000-8000-000000000002','auth_callback_completed','{}'::jsonb);

SELECT extensions.ok(
  (SELECT count(*)=2 FROM public.customer_activity_events
   WHERE user_id IN ('e7010000-0000-4000-8000-000000000001',
                     'e7010000-0000-4000-8000-000000000002')),
  'approved source and empty metadata are accepted'
);

DO $test$
DECLARE rejected boolean;
BEGIN
  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in','{"email":"private@example.invalid"}');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'arbitrary contact metadata is rejected');

  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in','{"password":"secret"}');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'credential metadata is rejected');

  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in','{"source":"unapproved_source"}');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'unapproved source labels are rejected');

  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in','{"source":123}');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'non-string source labels are rejected');

  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in',
      jsonb_build_object('source',repeat('x',65)));
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'source labels longer than 64 characters are rejected');

  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in','"scalar"');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'non-object JSON metadata is rejected');

  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in','["array"]');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'array JSON metadata is rejected');

  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000001','sign_in','{"source":null}');
  EXCEPTION WHEN check_violation THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'null source labels are rejected');
END
$test$;

SELECT set_config('request.jwt.claim.sub','e7010000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e7010000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_activity_events),
  0,
  'ordinary customer cannot read activity timeline, including own events'
);
INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
VALUES ('e7010000-0000-4000-8000-000000000001','sign_out',
        '{"source":"server_auth_action"}'::jsonb);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_activity_events),
  0,
  'ordinary customer still cannot read timeline after self-insert'
);

DO $test$
DECLARE rejected boolean;
BEGIN
  rejected := false;
  BEGIN
    INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
    VALUES ('e7010000-0000-4000-8000-000000000002','sign_in','{}'::jsonb);
  EXCEPTION WHEN insufficient_privilege THEN rejected := true;
  END;
  PERFORM extensions.ok(rejected,'customer cannot insert activity for another user');
END
$test$;

RESET ROLE;
SELECT set_config('request.jwt.claim.sub','e7010000-0000-4000-8000-000000000003',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e7010000-0000-4000-8000-000000000003","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.ok(public.is_admin_or_owner(),'Admin role is recognized by the authorization helper');
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_activity_events
   WHERE user_id IN ('e7010000-0000-4000-8000-000000000001',
                     'e7010000-0000-4000-8000-000000000002')),
  3,
  'Admin can read customer activity events across accounts'
);

RESET ROLE;
SELECT * FROM extensions.finish();
ROLLBACK;
