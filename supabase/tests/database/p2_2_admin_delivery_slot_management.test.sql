BEGIN;
SELECT extensions.plan(23);
SELECT extensions.ok(to_regprocedure('private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)') IS NOT NULL,'private delivery-slot manager exists');
SELECT extensions.ok(to_regprocedure('public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)') IS NOT NULL,'public delivery-slot RPC exists');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure),'private manager is SECURITY DEFINER');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure),'private manager pins empty search_path');
SELECT extensions.ok((SELECT prosecdef FROM pg_proc WHERE oid='public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure) AND (SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc WHERE oid='public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure),'public wrapper is SECURITY DEFINER with empty search_path');
SELECT extensions.ok(has_function_privilege('authenticated','public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)','EXECUTE'),'authenticated role can invoke guarded RPC');
SELECT extensions.ok(NOT has_function_privilege('anon','public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)','EXECUTE'),'anonymous role cannot invoke RPC');
SELECT extensions.ok(NOT has_function_privilege('authenticated','private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)','EXECUTE'),'authenticated cannot bypass public wrapper');
SELECT extensions.ok(NOT has_function_privilege('service_role','private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)','EXECUTE'),'service role has no direct private grant');
SELECT extensions.ok(pg_get_functiondef('private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure) LIKE '%private.is_admin_or_owner()%' AND pg_get_functiondef('private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure) LIKE '%private.write_admin_audit_log%','Primary Admin authorization and audit are mandatory');
SELECT extensions.ok(pg_get_functiondef('private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure) LIKE '%pg_advisory_xact_lock%' AND pg_get_functiondef('private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean)'::regprocedure) LIKE '%FOR UPDATE%','concurrent slot changes are serialized');
SELECT extensions.ok(NOT EXISTS(SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename='delivery_slots' AND cmd IN ('INSERT','UPDATE','DELETE','ALL')),'direct delivery-slot write policies are removed');
SELECT extensions.ok(NOT has_table_privilege('anon','public.delivery_slots','INSERT') AND NOT has_table_privilege('anon','public.delivery_slots','UPDATE') AND NOT has_table_privilege('anon','public.delivery_slots','DELETE') AND NOT has_table_privilege('anon','public.delivery_slots','TRUNCATE') AND NOT has_table_privilege('authenticated','public.delivery_slots','INSERT') AND NOT has_table_privilege('authenticated','public.delivery_slots','UPDATE') AND NOT has_table_privilege('authenticated','public.delivery_slots','DELETE') AND NOT has_table_privilege('authenticated','public.delivery_slots','TRUNCATE') AND NOT has_table_privilege('service_role','public.delivery_slots','INSERT') AND NOT has_table_privilege('service_role','public.delivery_slots','UPDATE') AND NOT has_table_privilege('service_role','public.delivery_slots','DELETE') AND NOT has_table_privilege('service_role','public.delivery_slots','TRUNCATE') AND has_table_privilege('anon','public.delivery_slots','SELECT') AND has_table_privilege('authenticated','public.delivery_slots','SELECT'),'anon/authenticated/service_role cannot write delivery slots but reads remain');

INSERT INTO auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('c1111111-1111-4111-8111-111111111111','authenticated','authenticated','dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
 ('c2222222-2222-4222-8222-222222222222','authenticated','authenticated','p24-slot-customer@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb)
ON CONFLICT (id) DO NOTHING;
UPDATE public.user_roles SET role='admin'::public.user_role_enum WHERE user_id='c1111111-1111-4111-8111-111111111111';

SELECT set_config('request.jwt.claim.sub','c1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims','{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.lives_ok(
  $$test$SELECT public.admin_save_delivery_slot('00000000-0000-0000-0000-000000000011','Morning','08:00','11:00','07:00','07:00',true)$test$$,
  'primary admin can update delivery slot via audited RPC'
);
RESET ROLE;
SELECT extensions.is((SELECT label FROM public.delivery_slots WHERE id='00000000-0000-0000-0000-000000000011'),'Morning','delivery slot update persists');
SELECT extensions.ok(
  EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid='public.delivery_slots'::regclass AND conname='delivery_slots_fixed_schedule_check'),
  'database constraint locks both finalized delivery windows'
);
SELECT extensions.is((SELECT count(*)::int FROM public.audit_logs WHERE table_name='delivery_slots' AND record_id='00000000-0000-0000-0000-000000000011' AND action='delivery_slot.updated'),1,'delivery slot update writes audit log');

SELECT set_config('request.jwt.claim.sub','c1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims','{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $test$SELECT public.admin_save_delivery_slot('00000000-0000-0000-0000-000000000011','Morning','09:00','12:00','07:00','07:00',true)$test$,
  '23514',
  NULL,
  'Primary Admin cannot change finalized morning delivery times'
);
SELECT extensions.throws_ok(
  $test$SELECT public.admin_save_delivery_slot('00000000-0000-0000-0000-000000000012','Evening Plus','17:00','21:00','16:00','16:00',true)$test$,
  '23514',
  NULL,
  'Primary Admin cannot rename finalized delivery slots'
);
SELECT extensions.throws_ok(
  $test$SELECT public.admin_save_delivery_slot('00000000-0000-0000-0000-000000000011','Morning','08:00','11:00','07:00','07:00',false)$test$,
  '23514',
  NULL,
  'Primary Admin cannot deactivate a finalized delivery slot'
);
SELECT extensions.throws_ok(
  $test$SELECT public.admin_save_delivery_slot('00000000-0000-0000-0000-000000000011','Bad','11:00','08:00','07:00','07:00',true)$test$,
  '22023',
  NULL,
  'invalid delivery window is rejected'
);
RESET ROLE;
UPDATE public.delivery_slots SET is_active=false WHERE slot_code='evening_slot';
SELECT set_config('request.jwt.claim.sub','c1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims','{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$test$SELECT public.admin_save_delivery_slot('00000000-0000-0000-0000-000000000011','Morning','08:00','11:00','07:00','07:00',false)$test$$,
  '23514',
  NULL,
  'last active slot cannot be deactivated'
);
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','c2222222-2222-4222-8222-222222222222',true);
SELECT set_config('request.jwt.claims','{"sub":"c2222222-2222-4222-8222-222222222222","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$test$SELECT public.admin_save_delivery_slot('00000000-0000-0000-0000-000000000011','Nope','08:00','11:00','07:00','07:00',true)$test$$,
  '42501',
  NULL,
  'non-admin cannot manage delivery slots'
);
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
