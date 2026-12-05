-- P4.2 behavioural coverage for the public physical stock receipt RPC.
-- Fixtures use the disposable seeded catalogue and are fully rolled back.
BEGIN;
SELECT extensions.plan(15);

CREATE TEMP TABLE p42_context ON COMMIT DROP AS
SELECT v.id AS vendor_id, a.id AS service_area_id
FROM public.vendors v
CROSS JOIN public.service_areas a
WHERE v.is_approved IS TRUE AND a.is_active IS TRUE
ORDER BY v.id, a.id
LIMIT 1;

CREATE TEMP TABLE p42_eligible ON COMMIT DROP AS
SELECT pv.id AS product_variant_id, p.id AS product_id,
       row_number() OVER (ORDER BY pv.id) AS line_no
FROM public.product_variants pv
JOIN public.products p ON p.id=pv.product_id
WHERE pv.is_orderable IS TRUE
  AND p.is_active IS TRUE
  AND p.product_type::text='grocery_dairy'
ORDER BY pv.id
LIMIT 2;

CREATE TEMP TABLE p42_milk ON COMMIT DROP AS
SELECT pv.id AS product_variant_id, pv.product_id
FROM public.product_variants pv
JOIN public.products p ON p.id=pv.product_id
WHERE p.product_type::text IN ('standard_milk','canteen_milk')
ORDER BY pv.id
LIMIT 1;

SELECT extensions.ok(EXISTS(SELECT 1 FROM p42_context),
  'disposable database has an approved vendor and active service area');
SELECT extensions.is((SELECT count(*)::integer FROM p42_eligible),2,
  'disposable catalogue has two active orderable grocery dairy SKUs');
SELECT extensions.ok(EXISTS(SELECT 1 FROM p42_milk),
  'disposable catalogue has a standard or canteen milk SKU for rejection coverage');

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('c4220000-0000-4000-8000-000000000001','authenticated','authenticated',
   'Dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles SET role='admin'
WHERE user_id='c4220000-0000-4000-8000-000000000001';

SELECT set_config('request.jwt.claim.sub','c4220000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c4220000-0000-4000-8000-000000000001","role":"authenticated"}',true);

CREATE TEMP TABLE p42_payload ON COMMIT DROP AS
SELECT c.vendor_id,c.service_area_id,
       pg_catalog.jsonb_agg(
         pg_catalog.jsonb_build_object(
           'product_variant_id',e.product_variant_id,
           'quantity',CASE WHEN e.line_no=1 THEN 3 ELSE 2 END,
           'unit_cost_paise',CASE WHEN e.line_no=1 THEN 1250 ELSE 2500 END
         ) ORDER BY e.line_no
       ) AS items
FROM p42_context c CROSS JOIN p42_eligible e
GROUP BY c.vendor_id,c.service_area_id;
GRANT SELECT ON p42_payload,p42_eligible,p42_milk TO authenticated;

CREATE TEMP TABLE p42_first (
  receipt_id uuid,
  receipt_number text,
  total_units integer,
  total_cost_paise bigint,
  was_replayed boolean
) ON COMMIT DROP;
GRANT SELECT,INSERT ON p42_first TO authenticated;
SET LOCAL ROLE authenticated;
INSERT INTO p42_first
SELECT * FROM public.receive_inventory_stock(
  (SELECT vendor_id FROM p42_payload),
  (SELECT service_area_id FROM p42_payload),
  'P4.2 behaviour fixture','multi-SKU receipt',
  (SELECT items FROM p42_payload),
  'c4220000-0000-4000-8000-000000000010'
);
RESET ROLE;

SELECT extensions.is((SELECT total_units FROM p42_first),5,
  'multi-SKU receipt returns the summed unit quantity');
SELECT extensions.is((SELECT total_cost_paise FROM p42_first),8750::bigint,
  'multi-SKU receipt returns the exact integer-paise total');
SELECT extensions.is((SELECT count(*)::integer FROM public.inventory_receipt_items
  WHERE receipt_id=(SELECT receipt_id FROM p42_first)),2,
  'receipt persists one immutable receipt item per SKU');
SELECT extensions.is((SELECT count(*)::integer FROM public.inventory_movements
  WHERE reference_id=(SELECT receipt_id::text FROM p42_first)
    AND movement_type='stock_receipt'),2,
  'receipt appends one stock-receipt movement per SKU');

CREATE TEMP TABLE p42_before_replay ON COMMIT DROP AS
SELECT
  (SELECT count(*)::integer FROM public.inventory_movements
   WHERE reference_id=(SELECT receipt_id::text FROM p42_first)) AS movement_count,
  (SELECT COALESCE(sum(i.available_stock),0)::integer
   FROM public.inventory i JOIN p42_eligible e ON e.product_variant_id=i.product_variant_id
   WHERE i.service_area_id=(SELECT service_area_id FROM p42_payload)) AS stock_total;

CREATE TEMP TABLE p42_replay (
  receipt_id uuid,
  receipt_number text,
  total_units integer,
  total_cost_paise bigint,
  was_replayed boolean
) ON COMMIT DROP;
GRANT SELECT,INSERT ON p42_replay TO authenticated;
SET LOCAL ROLE authenticated;
INSERT INTO p42_replay
SELECT * FROM public.receive_inventory_stock(
  (SELECT vendor_id FROM p42_payload),
  (SELECT service_area_id FROM p42_payload),
  'P4.2 behaviour fixture','multi-SKU receipt',
  (SELECT items FROM p42_payload),
  'c4220000-0000-4000-8000-000000000010'
);
RESET ROLE;

SELECT extensions.ok((SELECT was_replayed FROM p42_replay)
  AND (SELECT receipt_id FROM p42_replay)=(SELECT receipt_id FROM p42_first),
  'same actor, key and payload replay the original receipt');
SELECT extensions.is((SELECT count(*)::integer FROM public.inventory_movements
  WHERE reference_id=(SELECT receipt_id::text FROM p42_first)),
  (SELECT movement_count FROM p42_before_replay),
  'idempotent replay does not append duplicate movements');
SELECT extensions.is(
  (SELECT COALESCE(sum(i.available_stock),0)::integer
   FROM public.inventory i JOIN p42_eligible e ON e.product_variant_id=i.product_variant_id
   WHERE i.service_area_id=(SELECT service_area_id FROM p42_payload)),
  (SELECT stock_total FROM p42_before_replay),
  'idempotent replay does not increase stock a second time');

SELECT extensions.throws_ok(
  $$SELECT * FROM public.receive_inventory_stock(
    (SELECT vendor_id FROM p42_payload),(SELECT service_area_id FROM p42_payload),
    'P4.2 changed payload','changed details',
    (SELECT jsonb_set(items,'{0,quantity}','4'::jsonb) FROM p42_payload),
    'c4220000-0000-4000-8000-000000000010'
  )$$,
  '23505',NULL,'same actor and idempotency key reject a changed receipt payload');

SELECT extensions.throws_ok(
  $$SELECT * FROM public.receive_inventory_stock(
    (SELECT vendor_id FROM p42_payload),(SELECT service_area_id FROM p42_payload),
    'P4.2 milk rejection',NULL,
    jsonb_build_array(jsonb_build_object(
      'product_variant_id',(SELECT product_variant_id FROM p42_milk),
      'quantity',1,'unit_cost_paise',100
    )),
    'c4220000-0000-4000-8000-000000000011'
  )$$,
  '23514',NULL,'standard and canteen milk are rejected from physical receiving');

-- Toggle one disposable grocery SKU out of eligibility inside this rollback-only
-- transaction, invoke the public RPC, then leave the fixture state for rollback.
UPDATE public.products SET is_active=false
WHERE id=(SELECT product_id FROM p42_eligible WHERE line_no=1);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.receive_inventory_stock(
    (SELECT vendor_id FROM p42_payload),(SELECT service_area_id FROM p42_payload),
    NULL,NULL,
    jsonb_build_array(jsonb_build_object(
      'product_variant_id',(SELECT product_variant_id FROM p42_eligible WHERE line_no=1),
      'quantity',1,'unit_cost_paise',100
    )),
    'c4220000-0000-4000-8000-000000000012'
  )$$,
  '23514',NULL,'inactive products are rejected by the receipt RPC');

UPDATE public.products SET is_active=true
WHERE id=(SELECT product_id FROM p42_eligible WHERE line_no=1);
UPDATE public.product_variants SET is_orderable=false
WHERE id=(SELECT product_variant_id FROM p42_eligible WHERE line_no=1);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.receive_inventory_stock(
    (SELECT vendor_id FROM p42_payload),(SELECT service_area_id FROM p42_payload),
    NULL,NULL,
    jsonb_build_array(jsonb_build_object(
      'product_variant_id',(SELECT product_variant_id FROM p42_eligible WHERE line_no=1),
      'quantity',1,'unit_cost_paise',100
    )),
    'c4220000-0000-4000-8000-000000000013'
  )$$,
  '23514',NULL,'non-orderable variants are rejected by the receipt RPC');

SELECT extensions.is((SELECT count(*)::integer FROM public.inventory_receipts
  WHERE idempotency_key IN (
    'c4220000-0000-4000-8000-000000000011',
    'c4220000-0000-4000-8000-000000000012',
    'c4220000-0000-4000-8000-000000000013'
  )),0,'rejected SKU receipts leave no receipt headers behind');

SELECT * FROM extensions.finish();
ROLLBACK;
