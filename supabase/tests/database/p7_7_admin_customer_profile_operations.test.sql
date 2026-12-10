-- P7 customer profile operations: authorization, scope, and audit contract.
BEGIN;
SELECT extensions.plan(17);

SELECT extensions.ok(to_regprocedure('private.admin_update_customer_profile(uuid,text,text)') IS NOT NULL,'private customer profile updater exists');
SELECT extensions.ok(to_regprocedure('public.admin_update_customer_profile(uuid,text,text)') IS NOT NULL,'authenticated RPC entry point exists');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='private.admin_update_customer_profile(uuid,text,text)'::regprocedure),'private updater is SECURITY DEFINER');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.admin_update_customer_profile(uuid,text,text)'::regprocedure),'private updater pins an empty search_path');
SELECT extensions.ok((SELECT NOT prosecdef FROM pg_proc WHERE oid='public.admin_update_customer_profile(uuid,text,text)'::regprocedure),'public RPC wrapper remains SECURITY INVOKER');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.admin_update_customer_profile(uuid,text,text)'::regprocedure),'public RPC wrapper pins an empty search_path');
SELECT extensions.ok(pg_get_functiondef('public.admin_update_customer_profile(uuid,text,text)'::regprocedure) LIKE '%private.admin_update_customer_profile%','public RPC wrapper delegates to the private implementation');
SELECT extensions.ok(has_function_privilege('authenticated','public.admin_update_customer_profile(uuid,text,text)','EXECUTE'),'authenticated role can invoke the guarded RPC');
SELECT extensions.ok(NOT has_function_privilege('anon','public.admin_update_customer_profile(uuid,text,text)','EXECUTE'),'anonymous role cannot invoke the RPC');
SELECT extensions.ok(NOT has_function_privilege('service_role','public.admin_update_customer_profile(uuid,text,text)','EXECUTE'),'service role cannot invoke the public RPC directly');
SELECT extensions.ok(has_function_privilege('authenticated','private.admin_update_customer_profile(uuid,text,text)','EXECUTE'),'authenticated can execute the guarded private implementation through the invoker wrapper');
SELECT extensions.ok(NOT has_function_privilege('anon','private.admin_update_customer_profile(uuid,text,text)','EXECUTE'),'anonymous role cannot execute the private implementation');
SELECT extensions.ok(NOT has_function_privilege('service_role','private.admin_update_customer_profile(uuid,text,text)','EXECUTE'),'service role has no direct private updater grant');
SELECT extensions.ok(pg_get_functiondef('private.admin_update_customer_profile(uuid,text,text)'::regprocedure) LIKE '%private.is_admin_or_owner()%' AND pg_get_functiondef('private.admin_update_customer_profile(uuid,text,text)'::regprocedure) LIKE '%private.write_admin_audit_log%','private updater checks Primary Admin and writes audit history');
SELECT extensions.ok(pg_get_functiondef('private.admin_update_customer_profile(uuid,text,text)'::regprocedure) LIKE '%SET full_name%' AND pg_get_functiondef('private.admin_update_customer_profile(uuid,text,text)'::regprocedure) LIKE '%phone =%' AND pg_get_functiondef('private.admin_update_customer_profile(uuid,text,text)'::regprocedure) NOT LIKE '%email =%','profile mutation is limited to name and phone, never email');

INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES ('b7777777-7777-4777-8777-777777777777','authenticated','authenticated','p7-7-denied@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
SELECT set_config('request.jwt.claim.sub','b7777777-7777-4777-8777-777777777777',true);
SELECT set_config('request.jwt.claims','{"sub":"b7777777-7777-4777-8777-777777777777","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT public.admin_update_customer_profile('b7777777-7777-4777-8777-777777777777','Unauthorized update',NULL)$$,
  '42501','Primary Admin authorization required',
  'non-admin authenticated caller cannot update customer profile'
);
SELECT extensions.throws_ok(
  $q$SELECT private.admin_update_customer_profile('b7777777-7777-4777-8777-777777777777','Unauthorized direct call',NULL)$q$,
  '42501','Primary Admin authorization required',
  'non-admin cannot bypass the public wrapper by calling the guarded private implementation'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
