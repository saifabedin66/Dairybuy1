BEGIN;
SELECT extensions.plan(23);
SELECT extensions.ok(pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%p_operation IS NULL%' ,'null operation is rejected before mutation');
SELECT extensions.ok(to_regprocedure('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])') IS NOT NULL,'private service-area manager exists');
SELECT extensions.ok(to_regprocedure('public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])') IS NOT NULL,'public service-area RPC exists');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure),'private manager is SECURITY DEFINER');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure),'private manager pins empty search_path');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure),'public wrapper is SECURITY DEFINER with an empty search_path and delegates to the guarded private manager');
SELECT extensions.ok(has_function_privilege('authenticated','public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])','EXECUTE'),'authenticated role can invoke guarded RPC');
SELECT extensions.ok(NOT has_function_privilege('anon','public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])','EXECUTE'),'anonymous role cannot invoke RPC');
SELECT extensions.ok(NOT has_function_privilege('authenticated','private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])','EXECUTE'),'authenticated cannot bypass public wrapper');
SELECT extensions.ok(NOT has_function_privilege('service_role','private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])','EXECUTE'),'service role has no direct private grant');
SELECT extensions.ok(pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%private.is_admin_or_owner()%' AND pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%private.write_admin_audit_log%','Primary Admin authorization and transactional audit are mandatory');
SELECT extensions.ok(pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%pg_advisory_xact_lock%' AND pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%FOR UPDATE%','concurrent ownership changes are serialized');
SELECT extensions.ok(pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%cardinality%' AND pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%[0-9]{6}%' AND pg_get_functiondef('private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[])'::regprocedure) LIKE '%another active service area%','pincodes are validated and active collisions rejected');
SELECT extensions.ok(NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename IN ('service_areas','service_area_pincodes') AND cmd IN ('INSERT','UPDATE','DELETE','ALL')),'direct table write policies are removed so all mutations use the audited RPC');
SELECT extensions.ok(NOT has_table_privilege('anon','public.service_areas','INSERT') AND NOT has_table_privilege('anon','public.service_areas','UPDATE') AND NOT has_table_privilege('anon','public.service_areas','DELETE') AND NOT has_table_privilege('anon','public.service_areas','TRUNCATE') AND NOT has_table_privilege('anon','public.service_area_pincodes','INSERT') AND NOT has_table_privilege('anon','public.service_area_pincodes','UPDATE') AND NOT has_table_privilege('anon','public.service_area_pincodes','DELETE') AND NOT has_table_privilege('anon','public.service_area_pincodes','TRUNCATE') AND NOT has_table_privilege('authenticated','public.service_areas','INSERT') AND NOT has_table_privilege('authenticated','public.service_areas','UPDATE') AND NOT has_table_privilege('authenticated','public.service_areas','DELETE') AND NOT has_table_privilege('authenticated','public.service_areas','TRUNCATE') AND NOT has_table_privilege('authenticated','public.service_area_pincodes','INSERT') AND NOT has_table_privilege('authenticated','public.service_area_pincodes','UPDATE') AND NOT has_table_privilege('authenticated','public.service_area_pincodes','DELETE') AND NOT has_table_privilege('authenticated','public.service_area_pincodes','TRUNCATE') AND NOT has_table_privilege('service_role','public.service_areas','INSERT') AND NOT has_table_privilege('service_role','public.service_areas','UPDATE') AND NOT has_table_privilege('service_role','public.service_areas','DELETE') AND NOT has_table_privilege('service_role','public.service_areas','TRUNCATE') AND NOT has_table_privilege('service_role','public.service_area_pincodes','INSERT') AND NOT has_table_privilege('service_role','public.service_area_pincodes','UPDATE') AND NOT has_table_privilege('service_role','public.service_area_pincodes','DELETE') AND NOT has_table_privilege('service_role','public.service_area_pincodes','TRUNCATE'),'anon, authenticated and service_role cannot bypass the transactional RPC with direct writes or TRUNCATE');
SELECT extensions.ok(has_table_privilege('anon','public.service_areas','SELECT') AND has_table_privilege('anon','public.service_area_pincodes','SELECT') AND has_table_privilege('authenticated','public.service_areas','SELECT') AND has_table_privilege('authenticated','public.service_area_pincodes','SELECT'),'public serviceability and Admin read access remain available');

INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('b1111111-1111-4111-8111-111111111111','authenticated','authenticated','p24-admin@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
 ('b2222222-2222-4222-8222-222222222222','authenticated','authenticated','p24-customer@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
INSERT INTO public.user_roles(user_id, role) VALUES ('b1111111-1111-4111-8111-111111111111','admin'::public.user_role_enum)
ON CONFLICT (user_id) DO UPDATE SET role=EXCLUDED.role;

SELECT set_config('request.jwt.claim.sub','b1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims','{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.lives_ok(
  $$SELECT public.admin_save_service_area('create',NULL,'p24-test-area','P24 Test Area','Kolkata','West Bengal','test',true,ARRAY['700101','700102'])$$,
  'primary admin can create service area via audited RPC'
);
RESET ROLE;
SELECT extensions.is((SELECT count(*)::int FROM public.service_areas WHERE code='p24-test-area' AND is_active),1,'service area row is persisted');
SELECT extensions.is((SELECT count(*)::int FROM public.service_area_pincodes WHERE service_area_id=(SELECT id FROM public.service_areas WHERE code='p24-test-area') AND is_active),2,'active pincodes are persisted');
SELECT extensions.is((SELECT count(*)::int FROM public.audit_logs WHERE entity_type='service_areas' AND entity_id=(SELECT id::text FROM public.service_areas WHERE code='p24-test-area') AND action='service_area.created'),1,'service area create writes audit log');

SELECT set_config('request.jwt.claim.sub','b1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims','{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT public.admin_save_service_area('create',NULL,'p24-bad','P24 Bad','Kolkata','West Bengal',NULL,true,ARRAY['70010A'])$$,
  '22023',
  NULL,
  'invalid pincode is rejected'
);
SELECT extensions.throws_ok(
  $$SELECT public.admin_save_service_area('create',NULL,'p24-conflict','P24 Conflict','Kolkata','West Bengal',NULL,true,ARRAY['700101'])$$,
  '23505',
  NULL,
  'active pincode collision is rejected'
);
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','b2222222-2222-4222-8222-222222222222',true);
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT public.admin_save_service_area('create',NULL,'p24-nope','Nope','Kolkata','West Bengal',NULL,true,ARRAY['700199'])$$,
  '42501',
  NULL,
  'non-admin cannot manage service areas'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
