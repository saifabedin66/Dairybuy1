-- P7 customer profile operations: authorization, scope, and audit contract.
BEGIN;
SELECT extensions.plan(15);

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

SELECT * FROM extensions.finish();
ROLLBACK;
