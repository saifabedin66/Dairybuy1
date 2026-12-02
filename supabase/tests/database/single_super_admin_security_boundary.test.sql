-- P0 single primary Super Admin and audit/RLS boundary regression.
-- All synthetic Auth identities and role changes are rolled back.
BEGIN;
SELECT extensions.plan(52);

-- Exercise the migration's real role-provisioning operation against a legacy
-- state containing one owner and one old Admin. The index is temporarily
-- removed only inside this rollback-only test transaction to model that state.
SELECT extensions.ok(
  to_regprocedure('private.provision_primary_admin()') IS NOT NULL,
  'private primary Admin provisioner exists'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','private.provision_primary_admin()','EXECUTE'),
  'anonymous clients cannot execute primary Admin provisioning'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.provision_primary_admin()','EXECUTE'),
  'authenticated clients cannot execute primary Admin provisioning'
);

DROP INDEX public.user_roles_single_admin_idx;
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('f1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('f2222222-2222-4222-8222-222222222222','authenticated','authenticated',
   'p0-provision-legacy-owner@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('f3333333-3333-4333-8333-333333333333','authenticated','authenticated',
   'p0-provision-legacy-admin@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles SET role='owner'::public.user_role_enum
WHERE user_id='f2222222-2222-4222-8222-222222222222';
UPDATE public.user_roles SET role='admin'::public.user_role_enum
WHERE user_id='f3333333-3333-4333-8333-333333333333';

SELECT private.provision_primary_admin();

SELECT extensions.is(
  (SELECT role::text FROM public.user_roles
   WHERE user_id='f1111111-1111-4111-8111-111111111111' AND role='admin'),
  'admin',
  'provisioner assigns Admin to the verified primary identity'
);
SELECT extensions.is(
  (SELECT role::text FROM public.user_roles
   WHERE user_id='f2222222-2222-4222-8222-222222222222' AND role='customer'),
  'customer',
  'provisioner demotes the legacy owner to customer'
);
SELECT extensions.is(
  (SELECT role::text FROM public.user_roles
   WHERE user_id='f3333333-3333-4333-8333-333333333333' AND role='customer'),
  'customer',
  'provisioner demotes the legacy Admin to customer'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.user_roles WHERE role='admin'),
  1,
  'provisioner leaves exactly one Admin role'
);
CREATE UNIQUE INDEX user_roles_single_admin_idx
  ON public.user_roles ((role))
  WHERE role='admin'::public.user_role_enum;
DELETE FROM auth.users
WHERE id IN (
  'f1111111-1111-4111-8111-111111111111',
  'f2222222-2222-4222-8222-222222222222',
  'f3333333-3333-4333-8333-333333333333'
);

-- The Admin role is unique and cannot be mutated by authenticated clients.
SELECT extensions.ok(
  to_regclass('public.user_roles_single_admin_idx') IS NOT NULL,
  'a partial unique index enforces at most one Admin role'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.user_roles','INSERT'),
  'authenticated clients cannot insert role assignments'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.user_roles','UPDATE'),
  'authenticated clients cannot update role assignments'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.user_roles','DELETE'),
  'authenticated clients cannot delete role assignments'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM pg_policies
   WHERE schemaname='public' AND tablename='user_roles'
     AND cmd IN ('INSERT','UPDATE','DELETE','ALL')),
  0,
  'user_roles has no authenticated write policies'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.user_roles','SELECT'),
  'anonymous clients cannot read user roles'
);

-- Audit writer is an invoker wrapper around an identity-checking private function.
SELECT extensions.ok(
  NOT (SELECT prosecdef FROM pg_proc
       WHERE oid='public.write_admin_audit_log(text,text,text,jsonb,jsonb)'::regprocedure),
  'public audit RPC is SECURITY INVOKER and delegates to the guarded private writer'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.write_admin_audit_log(text,text,text,jsonb,jsonb)','EXECUTE'),
  'anonymous clients cannot execute the audit RPC'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.write_admin_audit_log(text,text,text,jsonb,jsonb)','EXECUTE'),
  'authenticated clients can reach the guarded audit RPC'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='private.write_admin_audit_log(text,text,text,jsonb,jsonb)'::regprocedure),
  'private audit writer is SECURITY DEFINER'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','private.write_admin_audit_log(text,text,text,jsonb,jsonb)','EXECUTE'),
  'authenticated callers can reach the private writer, which independently checks primary Admin identity'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.redact_audit_payload(jsonb)','EXECUTE'),
  'authenticated clients cannot call the internal redactor directly'
);
SELECT extensions.ok(
  (SELECT proconfig @> ARRAY['search_path=""']
   FROM pg_proc
   WHERE oid='private.write_admin_audit_log(text,text,text,jsonb,jsonb)'::regprocedure),
  'private audit writer pins an empty search_path'
);

-- The nine Advisor no-policy tables are intentionally service-role-only.
SELECT extensions.ok(
  (
    SELECT count(*) = 9
       AND bool_and(c.relrowsecurity)
       AND bool_and(NOT EXISTS (
         SELECT 1 FROM pg_policies pol
         WHERE pol.schemaname='public' AND pol.tablename=c.relname
       ))
    FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public'
      AND c.relname IN (
        'cod_collection_adjustments',
        'delivery_assignment_orders',
        'delivery_cash_handover_adjustments',
        'delivery_cash_handover_items',
        'delivery_cash_handovers',
        'first_order_milk_offer_claims',
        'first_order_milk_offer_config',
        'first_order_milk_offer_selections',
        'payment_webhook_events'
      )
  ),
  'all nine API-inaccessible operational tables have RLS enabled and no policies'
);
SELECT extensions.ok(
  (
    SELECT count(*) = 9
       AND bool_and(
         NOT has_table_privilege('anon',format('public.%I',c.relname),'SELECT')
         AND NOT has_table_privilege('anon',format('public.%I',c.relname),'INSERT')
         AND NOT has_table_privilege('authenticated',format('public.%I',c.relname),'SELECT')
         AND NOT has_table_privilege('authenticated',format('public.%I',c.relname),'INSERT')
         AND NOT has_table_privilege('authenticated',format('public.%I',c.relname),'UPDATE')
         AND NOT has_table_privilege('authenticated',format('public.%I',c.relname),'DELETE')
       )
    FROM pg_class c
    JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public'
      AND c.relname IN (
        'cod_collection_adjustments',
        'delivery_assignment_orders',
        'delivery_cash_handover_adjustments',
        'delivery_cash_handover_items',
        'delivery_cash_handovers',
        'first_order_milk_offer_claims',
        'first_order_milk_offer_config',
        'first_order_milk_offer_selections',
        'payment_webhook_events'
      )
  ),
  'anon and authenticated roles have no direct privileges on these operational tables'
);

-- Preserve the three documented transactional COD privilege boundaries.
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.create_cod_order(uuid,uuid,date,uuid,text)'::regprocedure),
  'public COD creation RPC retains its intentional SECURITY DEFINER boundary'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE'),
  'anonymous clients cannot execute COD creation'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE'),
  'authenticated customers can execute guarded COD creation'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.create_cod_order(uuid,uuid,date,uuid,text)','EXECUTE'),
  'authenticated clients cannot bypass the private COD implementation'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc WHERE oid='public.cancel_customer_cod_order(uuid)'::regprocedure),
  'public COD cancellation RPC retains its intentional SECURITY DEFINER boundary'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.cancel_customer_cod_order(uuid)','EXECUTE'),
  'anonymous clients cannot execute COD cancellation'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.cancel_customer_cod_order(uuid)','EXECUTE'),
  'authenticated customers can execute guarded COD cancellation'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.cancel_customer_cod_order(uuid)','EXECUTE'),
  'authenticated clients cannot bypass the private cancellation implementation'
);
SELECT extensions.ok(
  (SELECT prosecdef FROM pg_proc
   WHERE oid='public.transition_one_time_cod_order(uuid,public.order_status_enum,text)'::regprocedure),
  'public COD transition RPC retains its intentional SECURITY DEFINER boundary'
);
SELECT extensions.ok(
  NOT has_function_privilege('anon','public.transition_one_time_cod_order(uuid,public.order_status_enum,text)','EXECUTE'),
  'anonymous clients cannot execute COD fulfillment transitions'
);
SELECT extensions.ok(
  has_function_privilege('authenticated','public.transition_one_time_cod_order(uuid,public.order_status_enum,text)','EXECUTE'),
  'authenticated callers can reach the guarded COD transition RPC'
);
SELECT extensions.ok(
  NOT has_function_privilege('authenticated','private.transition_one_time_cod_order(uuid,public.order_status_enum,text)','EXECUTE'),
  'authenticated clients cannot bypass the private transition implementation'
);

-- Synthetic users: primary Admin, ordinary customer, legacy owner and manager.
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('a1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('b1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'p0-customer@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('c1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'p0-legacy-owner@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('d1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'p0-legacy-manager@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('e1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'p0-second-admin@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

UPDATE public.user_roles
SET role='admin'::public.user_role_enum
WHERE user_id='a1111111-1111-4111-8111-111111111111';
UPDATE public.user_roles
SET role='owner'::public.user_role_enum
WHERE user_id='c1111111-1111-4111-8111-111111111111';
UPDATE public.user_roles
SET role='manager'::public.user_role_enum
WHERE user_id='d1111111-1111-4111-8111-111111111111';

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.user_roles WHERE role='admin'::public.user_role_enum),
  1,
  'exactly one Admin role exists in the test fixture'
);

-- Primary Admin can pass the application and database authorization boundary.
SELECT set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(public.is_admin_or_owner(), 'confirmed primary Admin is authorized');
SELECT extensions.ok(public.is_staff(), 'primary Admin has staff access');
SELECT extensions.ok(
  public.has_staff_permission('manage_catalogue'::public.staff_permission_enum),
  'primary Admin has catalogue permission'
);
SELECT extensions.ok(NOT public.is_owner(), 'legacy owner helper does not grant a second Admin login');
SELECT extensions.ok(
  public.write_admin_audit_log(
    'admin.test','products','p0-audit-redaction',
    '{"name":"Milk","password":"do-not-store"}'::jsonb,
    '{"price_paise":8500,"access_token":"do-not-store","private_key":"do-not-store"}'::jsonb
  ) IS NOT NULL,
  'primary Admin can create an audit event'
);
SELECT extensions.ok(
  (
    SELECT old_values->>'password'='[REDACTED]'
       AND new_values->>'access_token'='[REDACTED]'
       AND new_values->>'private_key'='[REDACTED]'
       AND new_values->>'price_paise'='8500'
    FROM public.audit_logs
    WHERE table_name='products' AND record_id='p0-audit-redaction'
  ),
  'audit writer redacts nested credential-like values and preserves safe values'
);
SELECT extensions.is(
  (SELECT user_id::text FROM public.audit_logs
   WHERE table_name='products' AND record_id='p0-audit-redaction'),
  'a1111111-1111-4111-8111-111111111111',
  'audit actor is derived from auth.uid()'
);
RESET ROLE;

-- The unique index prevents another privileged Admin assignment.
SELECT extensions.throws_ok(
  $$UPDATE public.user_roles SET role='admin'
    WHERE user_id='e1111111-1111-4111-8111-111111111111'$$,
  '23505',
  NULL,
  'database prevents a second Admin role'
);

-- Signup trigger continues to create customer role; customer cannot use Admin RPC.
SELECT extensions.is(
  (SELECT role::text FROM public.user_roles
   WHERE user_id='b1111111-1111-4111-8111-111111111111'),
  'customer',
  'new Auth users continue to receive customer role'
);
SELECT set_config('request.jwt.claim.sub','b1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(NOT public.is_admin_or_owner(), 'customer cannot pass Admin authorization');
SELECT extensions.throws_ok(
  $$SELECT public.write_admin_audit_log('admin.test','products','customer-attempt',NULL,'{}'::jsonb)$$,
  '42501',
  NULL,
  'customer cannot write Admin audit events'
);
RESET ROLE;

-- Legacy owner and manager enum values are not effective Admin roles.
SELECT set_config('request.jwt.claim.sub','c1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(NOT public.is_admin_or_owner(), 'legacy owner role cannot pass Admin authorization');
SELECT extensions.ok(NOT public.is_owner(), 'legacy owner role has no owner privilege');
SELECT extensions.ok(NOT public.is_staff(), 'legacy owner role is not staff');
SELECT extensions.ok(
  NOT public.has_staff_permission('manage_inventory'::public.staff_permission_enum),
  'legacy owner role receives no inventory permission'
);
RESET ROLE;

SELECT set_config('request.jwt.claim.sub','d1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(NOT public.is_staff(), 'legacy manager role is not staff');
SELECT extensions.ok(
  NOT public.has_staff_permission('manage_inventory'::public.staff_permission_enum),
  'legacy manager role receives no inventory permission'
);

SELECT * FROM extensions.finish();
ROLLBACK;
