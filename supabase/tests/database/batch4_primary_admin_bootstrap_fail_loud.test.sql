-- Batch 4 (D4): provisioning without the verified primary Admin Auth user
-- (and without any existing privileged identity) must fail loudly.
BEGIN;
SELECT extensions.plan(4);

DELETE FROM public.user_roles
WHERE role IN ('owner'::public.user_role_enum, 'admin'::public.user_role_enum);
DELETE FROM auth.users WHERE pg_catalog.lower(email) = 'dairybuy@gmail.com';

SELECT extensions.throws_ok(
  $$SELECT private.provision_primary_admin()$$,
  'P0001',NULL,
  'provisioning without the verified primary Admin user fails loudly'
);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4300000-0000-4000-8000-000000000001','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

SELECT extensions.lives_ok(
  $$SELECT private.provision_primary_admin()$$,
  'provisioning succeeds once the verified primary Admin user exists'
);

SELECT extensions.is(
  (SELECT role::text FROM public.user_roles
   WHERE user_id='b4300000-0000-4000-8000-000000000001' AND role='admin'::public.user_role_enum),
  'admin',
  'provisioner assigns Admin to the verified primary identity'
);

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.user_roles WHERE role='admin'::public.user_role_enum),
  1,
  'provisioner leaves exactly one Admin role'
);

SELECT * FROM extensions.finish();
ROLLBACK;
