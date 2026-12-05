-- P4.5 fixture-backed stock and reservation audit behavior.
BEGIN;
SELECT extensions.plan(7);

CREATE TEMP TABLE p45_context ON COMMIT DROP AS
SELECT i.id AS inventory_id,i.product_variant_id,i.service_area_id
FROM public.inventory i
JOIN public.product_variants pv ON pv.id=i.product_variant_id
JOIN public.products p ON p.id=pv.product_id
WHERE p.product_type::text='grocery_dairy'
ORDER BY i.id
LIMIT 1;

SELECT extensions.ok(EXISTS(SELECT 1 FROM p45_context),
  'disposable database has a non-milk inventory row for reconciliation fixtures');

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('c4550000-0000-4000-8000-000000000001','authenticated','authenticated',
   'dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('c4550000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p45-audit-customer@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles SET role='admin'
WHERE user_id='c4550000-0000-4000-8000-000000000001';

CREATE TEMP TABLE p45_expected ON COMMIT DROP AS
SELECT c.inventory_id,
       COALESCE(SUM(im.change_amount) FILTER (
         WHERE im.movement_type IN ('stock_receipt','spoilage','damage','stocktake_adjustment','order_fulfilled')
       ),0)::integer AS baseline_available_ledger,
       COALESCE(SUM(im.change_amount) FILTER (
         WHERE im.movement_type IN ('order_reservation','order_reservation_release','order_fulfilled')
       ),0)::integer AS baseline_reserved_ledger
FROM p45_context c
LEFT JOIN public.inventory_movements im ON im.inventory_id=c.inventory_id
GROUP BY c.inventory_id;

INSERT INTO public.inventory_movements
  (inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT inventory_id,5,'stock_receipt','P4.5-stock-audit','P4.5 disposable drift fixture',
       'c4550000-0000-4000-8000-000000000001'::uuid
FROM p45_context
UNION ALL
SELECT inventory_id,2,'order_reservation','P4.5-reservation-audit','P4.5 disposable drift fixture',
       'c4550000-0000-4000-8000-000000000001'::uuid
FROM p45_context;

UPDATE public.inventory i
SET available_stock=GREATEST(e.baseline_available_ledger,0)+9,
    reserved_stock=GREATEST(e.baseline_available_ledger,0)+10
FROM p45_expected e
WHERE i.id=e.inventory_id;

CREATE TEMP TABLE p45_stock_findings (
  audit_type text,inventory_id uuid,product_variant_id varchar,service_area_id uuid,
  recorded_available_stock integer,ledger_available_stock integer,
  recorded_reserved_stock integer,ledger_reserved_stock integer,free_stock integer,
  safety_stock integer,detail text
) ON COMMIT DROP;
CREATE TEMP TABLE p45_reservation_findings (
  audit_type text,inventory_id uuid,order_id uuid,product_variant_id varchar,
  service_area_id uuid,recorded_reserved_stock integer,ledger_reserved_stock integer,
  order_status text,detail text
) ON COMMIT DROP;
GRANT INSERT,SELECT ON p45_stock_findings,p45_reservation_findings TO authenticated;

SELECT set_config('request.jwt.claim.sub','c4550000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c4550000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
INSERT INTO p45_stock_findings SELECT * FROM public.audit_inventory_stock();
INSERT INTO p45_reservation_findings SELECT * FROM public.audit_inventory_reservations();
RESET ROLE;

SELECT extensions.ok(EXISTS(
  SELECT 1 FROM p45_stock_findings f JOIN p45_context c USING (inventory_id)
  WHERE f.audit_type='on_hand_balance'
    AND f.recorded_available_stock>f.ledger_available_stock),
  'Admin stock audit reports an on-hand counter/ledger mismatch');

SELECT extensions.ok(EXISTS(
  SELECT 1 FROM p45_stock_findings f JOIN p45_context c USING (inventory_id)
  WHERE f.audit_type='reserved_balance'
    AND f.recorded_reserved_stock>f.ledger_reserved_stock),
  'Admin stock audit reports a reserved counter/ledger mismatch');

SELECT extensions.is((
  SELECT free_stock FROM p45_stock_findings f JOIN p45_context c USING (inventory_id)
  WHERE f.audit_type='free_stock_negative'),-1,
  'Admin stock audit exposes negative free stock without repairing it');

SELECT extensions.ok(EXISTS(
  SELECT 1 FROM p45_reservation_findings f JOIN p45_context c USING (inventory_id)
  WHERE f.audit_type='inventory_balance'
    AND f.recorded_reserved_stock>f.ledger_reserved_stock),
  'Admin reservation audit reports inventory reserved-counter drift and ledger values');

UPDATE public.user_roles SET role='customer'
WHERE user_id='c4550000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT * FROM public.audit_inventory_stock()$$,
  '42501',NULL,'authenticated non-Admin cannot run the stock audit');
SELECT extensions.throws_ok(
  $$SELECT * FROM public.audit_inventory_reservations()$$,
  '42501',NULL,'authenticated non-Admin cannot run the reservation audit');
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
