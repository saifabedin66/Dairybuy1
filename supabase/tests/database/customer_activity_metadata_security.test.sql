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
  'dairybuy@gmail.com','',now(),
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

CREATE FUNCTION pg_temp.activity_insert_rejected(
  p_user_id uuid,
  p_metadata jsonb,
  p_expected_state text DEFAULT '23514'
)
RETURNS boolean
LANGUAGE plpgsql
AS $function$
BEGIN
  INSERT INTO public.customer_activity_events(user_id,event_type,metadata)
  VALUES (p_user_id,'sign_in',p_metadata);
  RETURN false;
EXCEPTION
  WHEN OTHERS THEN
    RETURN SQLSTATE = p_expected_state;
END;
$function$;

SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    '{"email":"private@example.invalid"}'::jsonb
  ),
  'arbitrary contact metadata is rejected'
);
SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    '{"password":"secret"}'::jsonb
  ),
  'credential metadata is rejected'
);
SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    '{"source":"unapproved_source"}'::jsonb
  ),
  'unapproved source labels are rejected'
);
SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    '{"source":123}'::jsonb
  ),
  'non-string source labels are rejected'
);
SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    jsonb_build_object('source',repeat('x',65))
  ),
  'source labels longer than 64 characters are rejected'
);
SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    '"scalar"'::jsonb
  ),
  'non-object JSON metadata is rejected'
);
SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    '["array"]'::jsonb
  ),
  'array JSON metadata is rejected'
);
SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000001',
    '{"source":null}'::jsonb
  ),
  'null source labels are rejected'
);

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

SELECT extensions.ok(
  pg_temp.activity_insert_rejected(
    'e7010000-0000-4000-8000-000000000002',
    '{}'::jsonb,
    '42501'
  ),
  'customer cannot insert activity for another user'
);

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
