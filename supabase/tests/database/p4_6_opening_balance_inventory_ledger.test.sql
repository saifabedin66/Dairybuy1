-- P4.6 opening-balance movement is counted as physical on-hand stock.
BEGIN;
SELECT extensions.plan(3);

CREATE TEMP TABLE p46_context ON COMMIT DROP AS
SELECT i.id AS inventory_id,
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

SELECT extensions.ok(EXISTS(SELECT 1 FROM p46_context),
  'disposable database has an inventory row for opening-balance test');

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('c4660000-0000-4000-8000-000000000001','authenticated','authenticated',
   'dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

UPDATE public.user_roles SET role='admin'
WHERE user_id='c4660000-0000-4000-8000-000000000001';

INSERT INTO public.inventory_movements
  (inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT inventory_id,7,'opening_balance','P4.6-opening-balance-test',
       'Disposable fixture: physical opening balance, not a vendor receipt',
       'c4660000-0000-4000-8000-000000000001'::uuid
FROM p46_context;

UPDATE public.inventory i
SET available_stock=c.baseline_available+7,
    reserved_stock=c.baseline_reserved
FROM p46_context c
WHERE i.id=c.inventory_id;

SELECT set_config('request.jwt.claim.sub',
  'c4660000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c4660000-0000-4000-8000-000000000001","role":"authenticated"}',true);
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
