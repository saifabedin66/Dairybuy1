-- P4.6 opening-balance movement is counted as physical on-hand stock.
BEGIN;
SELECT extensions.plan(4);

-- The database-RBAC workflow runs against a clean disposable Supabase stack,
-- so provision the canonical Primary Admin fixture when it is absent. Reuse
-- an existing canonical identity and never create a second Admin identity.
-- The enclosing transaction rolls this fixture back after the assertions.
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,
   raw_app_meta_data,raw_user_meta_data)
SELECT
  'c4660000-0000-4000-8000-000000000001'::uuid,
  'authenticated','authenticated','dairybuy@gmail.com','',
  pg_catalog.now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb
WHERE NOT EXISTS (
  SELECT 1 FROM auth.users WHERE pg_catalog.lower(email)='dairybuy@gmail.com'
);

UPDATE auth.users
SET email_confirmed_at=COALESCE(email_confirmed_at,pg_catalog.now())
WHERE pg_catalog.lower(email)='dairybuy@gmail.com';

INSERT INTO public.user_roles (user_id,role)
SELECT id,'admin'::public.user_role_enum
FROM auth.users
WHERE pg_catalog.lower(email)='dairybuy@gmail.com'
ON CONFLICT (user_id,role) DO NOTHING;

CREATE TEMP TABLE p46_context ON COMMIT DROP AS
SELECT i.id AS inventory_id,
       (
         SELECT ur.user_id
         FROM public.user_roles ur
         JOIN auth.users au ON au.id=ur.user_id
         WHERE ur.role='admin'
           AND pg_catalog.lower(au.email)='dairybuy@gmail.com'
           AND au.email_confirmed_at IS NOT NULL
         LIMIT 1
       ) AS admin_user_id,
       COALESCE(SUM(im.change_amount) FILTER (
         WHERE im.movement_type IN (
           'opening_balance','stock_receipt','spoilage','damage',
           'stocktake_adjustment','order_fulfilled'
         )
       ),0)::integer AS baseline_available,
       COALESCE(SUM(im.change_amount) FILTER (
         WHERE im.movement_type IN (
           'order_reservation','order_reservation_release','order_fulfilled'
         )
       ),0)::integer AS baseline_reserved
FROM public.inventory i
LEFT JOIN public.inventory_movements im ON im.inventory_id=i.id
GROUP BY i.id
ORDER BY i.id
LIMIT 1;

GRANT SELECT ON p46_context TO authenticated;

SELECT extensions.ok(EXISTS(SELECT 1 FROM p46_context),
  'disposable database has an inventory row for opening-balance test');

SELECT extensions.ok(
  EXISTS(SELECT 1 FROM p46_context WHERE admin_user_id IS NOT NULL),
  'canonical verified Primary Admin exists in the disposable database'
);

INSERT INTO public.inventory_movements
  (inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT inventory_id,7,'opening_balance','P4.6-opening-balance-test',
       'Disposable fixture: physical opening balance, not a vendor receipt',
       admin_user_id
FROM p46_context;

UPDATE public.inventory i
SET available_stock=c.baseline_available+7,
    reserved_stock=c.baseline_reserved
FROM p46_context c
WHERE i.id=c.inventory_id;

SELECT set_config('request.jwt.claim.sub',
  (SELECT admin_user_id::text FROM p46_context),true);
SELECT set_config('request.jwt.claims',
  pg_catalog.jsonb_build_object(
    'sub',(SELECT admin_user_id::text FROM p46_context),
    'role','authenticated'
  )::text,true);
SET LOCAL ROLE authenticated;

SELECT extensions.is((
  SELECT count(*)::integer
  FROM public.audit_inventory_stock() a
  JOIN p46_context c ON c.inventory_id=a.inventory_id
  WHERE a.audit_type='on_hand_balance'
),0,'opening_balance movement reconciles the inventory on-hand counter');

RESET ROLE;

SELECT extensions.ok(
  position('opening_balance' IN pg_get_functiondef(
    'private.audit_inventory_stock()'::regprocedure
  ))>0,
  'private stock audit explicitly includes opening_balance in available ledger movements'
);

SELECT * FROM extensions.finish();
ROLLBACK;
