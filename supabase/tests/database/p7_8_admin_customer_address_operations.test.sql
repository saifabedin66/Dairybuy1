-- P7 customer address operations: guarded CRUD, serviceability, defaults, audit and FK protection.
BEGIN;
SELECT extensions.plan(20);

SELECT extensions.ok(to_regprocedure('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)') IS NOT NULL,'private address manager exists');
SELECT extensions.ok(to_regprocedure('public.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)') IS NOT NULL,'public RPC entry point exists');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure),'private manager is SECURITY DEFINER');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure),'private manager pins empty search_path');
SELECT extensions.ok((SELECT NOT prosecdef FROM pg_proc WHERE oid='public.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure),'public wrapper remains SECURITY INVOKER');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure),'public wrapper pins empty search_path');
SELECT extensions.ok(pg_get_functiondef('public.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%private.admin_manage_customer_address%','public wrapper delegates to private implementation');
SELECT extensions.ok(has_function_privilege('authenticated','public.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)','EXECUTE'),'authenticated can invoke guarded wrapper');
SELECT extensions.ok(NOT has_function_privilege('anon','public.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)','EXECUTE'),'anon cannot invoke wrapper');
SELECT extensions.ok(NOT has_function_privilege('service_role','public.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)','EXECUTE'),'service role cannot invoke public wrapper directly');
SELECT extensions.ok(has_function_privilege('authenticated','private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)','EXECUTE'),'authenticated can execute guarded private implementation through invoker wrapper');
SELECT extensions.ok(NOT has_function_privilege('anon','private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)','EXECUTE'),'anon cannot execute private implementation');
SELECT extensions.ok(NOT has_function_privilege('service_role','private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)','EXECUTE'),'service role has no direct private grant');
SELECT extensions.ok(pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%private.is_admin_or_owner()%' AND pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%private.write_admin_audit_log%','Primary Admin guard and audit writer are required');
SELECT extensions.ok(pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%service_area_pincodes%' AND pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%is_active%','address writes validate active serviceability');
SELECT extensions.ok(pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%FOR UPDATE%' AND pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%profiles%','address mutations serialize on customer profile');
SELECT extensions.ok(pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%replacement_default_selected%' AND pg_get_functiondef('private.admin_manage_customer_address(text,uuid,uuid,text,text,text,text,text,text,text,text,text)'::regprocedure) LIKE '%foreign_key_violation%','delete protects referenced addresses and selects replacement default');
SELECT extensions.ok(EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.orders'::regclass AND confrelid='public.customer_addresses'::regclass AND confdeltype='r') AND EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='public.subscriptions'::regclass AND confrelid='public.customer_addresses'::regclass AND confdeltype='r'),'order and subscription address references use RESTRICT deletion');

INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES ('b8888888-8888-4888-8888-888888888888','authenticated','authenticated','p7-8-denied@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
SELECT set_config('request.jwt.claim.sub','b8888888-8888-4888-8888-888888888888',true);
SELECT set_config('request.jwt.claims','{"sub":"b8888888-8888-4888-8888-888888888888","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT public.admin_manage_customer_address('create','b8888888-8888-4888-8888-888888888888',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)$$,
  '42501','Primary Admin authorization required',
  'non-admin authenticated caller cannot manage customer addresses'
);
SELECT extensions.throws_ok(
  $q$SELECT private.admin_manage_customer_address('create','b8888888-8888-4888-8888-888888888888',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)$q$,
  '42501','Primary Admin authorization required',
  'non-admin cannot bypass the public wrapper by calling the guarded private implementation'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
