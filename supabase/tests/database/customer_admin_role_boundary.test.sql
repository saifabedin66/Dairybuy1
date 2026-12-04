-- Customer + single primary Admin authorization regression.
-- Synthetic users and role rows are rolled back.
BEGIN;
SELECT extensions.plan(15);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','authenticated','authenticated',
   'rls-legacy-manager@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"Legacy Manager"}'::jsonb),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"Primary Admin"}'::jsonb);

UPDATE public.user_roles
SET role='manager'::public.user_role_enum
WHERE user_id='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
UPDATE public.user_roles
SET role='admin'::public.user_role_enum
WHERE user_id='dddddddd-dddd-4ddd-8ddd-dddddddddddd';

SELECT set_config('request.jwt.claim.sub','cccccccc-cccc-4ccc-8ccc-cccccccccccc',true);
SELECT set_config('request.jwt.claims','{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.ok(NOT public.is_staff(), 'legacy manager is not staff');
SELECT extensions.ok(NOT public.is_admin_or_owner(), 'legacy manager is not Admin');
SELECT extensions.ok(NOT public.has_staff_permission('manage_catalogue'::public.staff_permission_enum), 'legacy manager cannot manage catalogue');
SELECT extensions.ok(NOT public.has_staff_permission('manage_inventory'::public.staff_permission_enum), 'legacy manager cannot manage inventory');
SELECT extensions.ok(NOT public.has_staff_permission('manage_pricing'::public.staff_permission_enum), 'legacy manager cannot manage pricing');
SELECT extensions.ok(NOT public.has_staff_permission('manage_vendors'::public.staff_permission_enum), 'legacy manager cannot manage vendors');
SELECT extensions.is((SELECT count(*)::int FROM public.inventory), 0, 'legacy manager cannot read inventory');
SELECT extensions.is((SELECT count(*)::int FROM public.inventory_movements), 0, 'legacy manager cannot read inventory movements');
SELECT extensions.ok(
  CASE WHEN has_table_privilege('authenticated','public.cod_collections','SELECT')
    THEN (SELECT count(*) = 0 FROM public.cod_collections)
    ELSE true
  END,
  'legacy manager cannot read COD collections (no table grant or RLS-hidden rows)'
);
SELECT extensions.ok(
  CASE WHEN has_table_privilege('authenticated','public.delivery_assignments','SELECT')
    THEN (SELECT count(*) = 0 FROM public.delivery_assignments)
    ELSE true
  END,
  'legacy manager cannot read delivery assignments (no table grant or RLS-hidden rows)'
);
SELECT extensions.ok(
  CASE WHEN has_table_privilege('authenticated','public.audit_logs','SELECT')
    THEN (SELECT count(*) = 0 FROM public.audit_logs)
    ELSE true
  END,
  'legacy manager cannot read Admin audit logs (no table grant or RLS-hidden rows)'
);

RESET ROLE;
SELECT set_config('request.jwt.claim.sub','dddddddd-dddd-4ddd-8ddd-dddddddddddd',true);
SELECT set_config('request.jwt.claims','{"sub":"dddddddd-dddd-4ddd-8ddd-dddddddddddd","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.ok(public.is_admin_or_owner(), 'verified primary Admin retains Admin authorization');
SELECT extensions.ok(public.is_staff(), 'verified primary Admin retains staff access');
SELECT extensions.ok(public.has_staff_permission('manage_catalogue'::public.staff_permission_enum), 'verified primary Admin retains catalogue management');
SELECT extensions.ok(NOT public.is_owner(), 'legacy owner helper does not grant separate privileged access');

SELECT * FROM extensions.finish();
ROLLBACK;
