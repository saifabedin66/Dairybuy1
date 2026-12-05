-- P4.3 behaviour tests against disposable seeded physical inventory.
BEGIN;
SELECT extensions.plan(19);

CREATE TEMP TABLE p43_context ON COMMIT DROP AS
SELECT i.id AS inventory_id,p.id AS product_id,pv.id AS product_variant_id,
       i.available_stock,i.reserved_stock
FROM public.inventory i
JOIN public.product_variants pv ON pv.id=i.product_variant_id
JOIN public.products p ON p.id=pv.product_id
WHERE p.product_type::text='grocery_dairy'
  AND p.is_active IS TRUE AND pv.is_orderable IS TRUE
ORDER BY i.id
LIMIT 1;

CREATE TEMP TABLE p43_milk_context ON COMMIT DROP AS
SELECT pv.id AS product_variant_id,a.id AS service_area_id
FROM public.product_variants pv
JOIN public.products p ON p.id=pv.product_id
CROSS JOIN LATERAL (
  SELECT id FROM public.service_areas WHERE is_active IS TRUE ORDER BY id LIMIT 1
) a
WHERE p.product_type::text IN ('standard_milk','canteen_milk')
ORDER BY pv.id
LIMIT 1;

INSERT INTO public.inventory(product_variant_id,service_area_id,available_stock,reserved_stock)
SELECT m.product_variant_id,m.service_area_id,10,0 FROM p43_milk_context m
ON CONFLICT (product_variant_id,service_area_id) DO NOTHING;

CREATE TEMP TABLE p43_milk_inventory ON COMMIT DROP AS
SELECT i.id AS inventory_id
FROM public.inventory i
JOIN p43_milk_context m ON m.product_variant_id=i.product_variant_id
  AND m.service_area_id=i.service_area_id;

SELECT extensions.ok(EXISTS(SELECT 1 FROM p43_context),
  'disposable catalogue has an eligible physical grocery inventory row');
SELECT extensions.ok(EXISTS(SELECT 1 FROM p43_milk_inventory),
  'disposable catalogue has a physical milk inventory fixture for rejection coverage');

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('c4330000-0000-4000-8000-000000000001','authenticated','authenticated',
   'Dairybuy@gmail.com','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles SET role='admin'
WHERE user_id='c4330000-0000-4000-8000-000000000001';

SELECT set_config('request.jwt.claim.sub','c4330000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"c4330000-0000-4000-8000-000000000001","role":"authenticated"}',true);

UPDATE public.inventory SET available_stock=100,reserved_stock=10
WHERE id=(SELECT inventory_id FROM p43_context);

CREATE TEMP TABLE p43_first (
  adjustment_id uuid,adjustment_number text,inventory_id uuid,adjustment_type text,
  quantity_delta integer,available_stock integer,reserved_stock integer,was_replayed boolean
) ON COMMIT DROP;
CREATE TEMP TABLE p43_replay (LIKE p43_first) ON COMMIT DROP;
CREATE TEMP TABLE p43_extra (LIKE p43_first) ON COMMIT DROP;
GRANT SELECT ON p43_context TO authenticated;
GRANT SELECT,INSERT ON p43_first,p43_replay,p43_extra TO authenticated;

SET LOCAL ROLE authenticated;
INSERT INTO p43_first
SELECT * FROM public.adjust_inventory_stock(
  (SELECT inventory_id FROM p43_context),'spoilage',2,'expired product','P4.3 fixture',
  'c4330000-0000-4000-8000-000000000010'
);
RESET ROLE;

SELECT extensions.is((SELECT quantity_delta FROM p43_first),-2,
  'spoilage positive units are recorded as a negative stock movement');
SELECT extensions.is((SELECT available_stock FROM p43_first),98,
  'successful spoilage atomically decrements physical on-hand stock');

SET LOCAL ROLE authenticated;
INSERT INTO p43_extra
SELECT * FROM public.adjust_inventory_stock(
  (SELECT inventory_id FROM p43_context),'damage',1,'damaged package',NULL,
  'c4330000-0000-4000-8000-000000000017'
);
INSERT INTO p43_extra
SELECT * FROM public.adjust_inventory_stock(
  (SELECT inventory_id FROM p43_context),'stocktake_adjustment',-1,'cycle count correction',NULL,
  'c4330000-0000-4000-8000-000000000018'
);
INSERT INTO p43_extra
SELECT * FROM public.adjust_inventory_stock(
  (SELECT inventory_id FROM p43_context),'stocktake_adjustment',4,'cycle count correction',NULL,
  'c4330000-0000-4000-8000-000000000019'
);
RESET ROLE;

SELECT extensions.is((SELECT quantity_delta FROM p43_extra ORDER BY adjustment_number LIMIT 1),-1,
  'damage positive units are recorded as a negative stock movement');
SELECT extensions.is((SELECT quantity_delta FROM p43_extra ORDER BY adjustment_number OFFSET 1 LIMIT 1),-1,
  'signed negative stocktake quantities remain negative deltas');
SELECT extensions.is((SELECT quantity_delta FROM p43_extra ORDER BY adjustment_number OFFSET 2 LIMIT 1),4,
  'signed positive stocktake quantities remain positive deltas');

CREATE TEMP TABLE p43_movement_count ON COMMIT DROP AS
SELECT count(*)::integer AS total
FROM public.inventory_movements
WHERE reference_id=(SELECT adjustment_id::text FROM p43_first);

SET LOCAL ROLE authenticated;
INSERT INTO p43_replay
SELECT * FROM public.adjust_inventory_stock(
  (SELECT inventory_id FROM p43_context),'spoilage',2,'expired product','P4.3 fixture',
  'c4330000-0000-4000-8000-000000000010'
);
RESET ROLE;

SELECT extensions.ok((SELECT was_replayed FROM p43_replay)
  AND (SELECT adjustment_id FROM p43_replay)=(SELECT adjustment_id FROM p43_first),
  'same actor, key and payload replay the original adjustment');
SELECT extensions.is((SELECT count(*)::integer FROM public.inventory_movements
  WHERE reference_id=(SELECT adjustment_id::text FROM p43_first)),
  (SELECT total FROM p43_movement_count),
  'adjustment replay does not append duplicate ledger movements');

SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_context),'spoilage',3,'changed quantity','P4.3 fixture',
    'c4330000-0000-4000-8000-000000000010'
  )$$,
  '23505',NULL,'same idempotency key with changed payload is rejected');

SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_context),'stocktake_adjustment',1000001,'count correction',NULL,
    'c4330000-0000-4000-8000-000000000011'
  )$$,
  '22023',NULL,'adjustment quantity magnitude above one million is rejected');
SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_context),'stocktake_adjustment',0,'count correction',NULL,
    'c4330000-0000-4000-8000-000000000012'
  )$$,
  '22023',NULL,'zero adjustment quantity is rejected');
SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_milk_inventory),'damage',1,'milk damage',NULL,
    'c4330000-0000-4000-8000-000000000020'
  )$$,
  '23514',NULL,'centrally supplied milk is rejected from physical adjustments');

UPDATE public.inventory SET available_stock=100,reserved_stock=99
WHERE id=(SELECT inventory_id FROM p43_context);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_context),'stocktake_adjustment',-2,'count correction',NULL,
    'c4330000-0000-4000-8000-000000000013'
  )$$,
  '23514',NULL,'negative stocktake cannot consume reserved units');

UPDATE public.inventory SET available_stock=100,reserved_stock=10
WHERE id=(SELECT inventory_id FROM p43_context);
UPDATE public.products SET is_active=false
WHERE id=(SELECT product_id FROM p43_context);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_context),'damage',1,'inactive product',NULL,
    'c4330000-0000-4000-8000-000000000014'
  )$$,
  '23514',NULL,'inactive products are rejected by the adjustment RPC');
UPDATE public.products SET is_active=true
WHERE id=(SELECT product_id FROM p43_context);

UPDATE public.product_variants SET is_orderable=false
WHERE id=(SELECT product_variant_id FROM p43_context);
SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_context),'damage',1,'unorderable product',NULL,
    'c4330000-0000-4000-8000-000000000015'
  )$$,
  '23514',NULL,'non-orderable variants are rejected by the adjustment RPC');
UPDATE public.product_variants SET is_orderable=true
WHERE id=(SELECT product_variant_id FROM p43_context);

UPDATE public.user_roles SET role='customer'
WHERE user_id='c4330000-0000-4000-8000-000000000001';
SELECT extensions.throws_ok(
  $$SELECT * FROM public.adjust_inventory_stock(
    (SELECT inventory_id FROM p43_context),'damage',1,'unauthorized request',NULL,
    'c4330000-0000-4000-8000-000000000016'
  )$$,
  '42501',NULL,'non-admin authenticated callers cannot adjust stock');

SELECT extensions.throws_ok(
  $$UPDATE public.inventory_movements SET notes='tampered'
    WHERE reference_id=(SELECT adjustment_id::text FROM p43_first)$$,
  '55000',NULL,'inventory movement update is rejected by the immutable ledger trigger');
SELECT extensions.throws_ok(
  $$DELETE FROM public.inventory_movements
    WHERE reference_id=(SELECT adjustment_id::text FROM p43_first)$$,
  '55000',NULL,'inventory movement delete is rejected by the immutable ledger trigger');

SELECT * FROM extensions.finish();
ROLLBACK;
