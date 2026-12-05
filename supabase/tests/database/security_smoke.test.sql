-- Dairybuy database security smoke tests (pgTAP)
-- Run with: supabase test db
-- Uses only transaction-local JWT claims and rolls back all changes.

begin;

select extensions.plan(31);

-- Schema and auth provisioning baseline.
select extensions.ok(
  (select count(*) > 0 and bool_and(rowsecurity)
   from pg_tables where schemaname = 'public'),
  'all public tables have row-level security enabled'
);
select extensions.ok(to_regclass('public.profiles') is not null, 'profiles table exists');
select extensions.ok(to_regclass('public.user_roles') is not null, 'user_roles table exists');
select extensions.ok(to_regclass('public.products') is not null, 'products table exists');
select extensions.ok(to_regclass('public.orders') is not null, 'orders table exists');
select extensions.ok(to_regprocedure('public.handle_new_user()') is not null, 'signup provisioning function exists');
select extensions.ok(
  exists (
    select 1
    from pg_trigger t
    join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'auth'
      and c.relname = 'users'
      and t.tgname = 'on_auth_user_created'
      and not t.tgisinternal
  ),
  'auth.users signup trigger exists'
);

-- Provision the one approved primary Admin identity for this isolated test.
insert into auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
values
  ('99999999-9999-4999-8999-999999999999','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
update public.user_roles
set role='admin'::public.user_role_enum
where user_id='99999999-9999-4999-8999-999999999999';

select set_config('request.jwt.claim.sub','99999999-9999-4999-8999-999999999999',true);
select set_config(
  'request.jwt.claims',
  '{"sub":"99999999-9999-4999-8999-999999999999","role":"authenticated"}',
  true
);
set local role authenticated;

select extensions.ok(not public.is_owner(), 'primary Admin does not grant legacy owner access');
select extensions.ok(public.is_admin_or_owner(), 'verified primary Admin is authorized');
select extensions.ok(public.is_staff(), 'verified primary Admin is staff');
select extensions.ok(
  (select count(*) = 1 from public.user_roles where user_id = auth.uid()),
  'primary Admin has exactly one role assignment'
);
select extensions.ok(
  (select count(*) = 12 from public.products),
  'primary Admin can read the seeded product catalogue'
);

-- A non-owner authenticated identity must not gain staff/owner privileges.
select set_config('request.jwt.claim.sub', '11111111-1111-4111-8111-111111111111', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);
select extensions.ok(not public.is_owner(), 'ordinary authenticated user is not owner');
select extensions.ok(not public.is_admin_or_owner(), 'ordinary authenticated user is not admin or owner');
select extensions.ok(not public.is_staff(), 'ordinary authenticated user is not staff');
select extensions.ok(
  (select count(*) = 0 from public.user_roles where user_id = auth.uid()),
  'ordinary authenticated user cannot see another user roles'
);
select extensions.ok((select count(*) = 0 from public.orders), 'ordinary user sees no other customers orders');
select extensions.ok((select count(*) = 0 from public.profiles), 'ordinary user sees no other customers profiles');

-- Anonymous visitors may read public catalogue data, but not private records.
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select extensions.ok(not has_schema_privilege('anon','private','USAGE'), 'anonymous visitor cannot resolve private authorization helpers');
select extensions.ok(not has_table_privilege('anon','public.user_roles','SELECT'), 'anonymous visitor cannot read role assignments');
select extensions.ok(not has_table_privilege('anon','public.audit_logs','SELECT'), 'anonymous visitor cannot read Admin audit records');
select extensions.ok((select count(*) = 12 from public.products), 'anonymous visitor can read active public products');
select extensions.ok(not has_table_privilege('anon','public.orders','SELECT'), 'anonymous visitor has no direct orders table access');
select extensions.ok(not has_table_privilege('anon','public.profiles','SELECT'), 'anonymous visitor has no direct profiles table access');

-- Privilege hardening checks.
reset role;
select extensions.ok(
  not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'orders'
      and cmd in ('INSERT', 'ALL')
  ),
  'orders has no direct client INSERT or ALL policy'
);
select extensions.ok(
  not has_function_privilege('authenticated', 'public.get_user_roles(uuid)', 'EXECUTE'),
  'authenticated cannot directly execute get_user_roles'
);
select extensions.ok(
  not has_function_privilege('anon', 'public.get_user_roles(uuid)', 'EXECUTE'),
  'anonymous cannot directly execute get_user_roles'
);
select extensions.ok(
  not has_function_privilege('authenticated', 'public.handle_new_user()', 'EXECUTE'),
  'authenticated cannot directly execute signup trigger function'
);
select extensions.ok(
  not has_function_privilege('anon', 'public.handle_new_user()', 'EXECUTE'),
  'anonymous cannot directly execute signup trigger function'
);
select extensions.ok(
  not has_schema_privilege('authenticated', 'public', 'CREATE'),
  'authenticated cannot create objects in public schema'
);
select extensions.ok(
  not has_schema_privilege('anon', 'public', 'CREATE'),
  'anonymous cannot create objects in public schema'
);

select * from extensions.finish();
rollback;
