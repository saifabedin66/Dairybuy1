-- P2 primary-Admin vendor pricing RPC and primary product image behaviour.
BEGIN;
SELECT extensions.plan(34);

-- Function boundary and minimum grants.
SELECT extensions.ok(to_regprocedure('public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)') IS NOT NULL,
  'audited vendor price RPC exists');
SELECT extensions.ok(has_table_privilege('authenticated','public.vendors','SELECT'),
  'cookie-scoped Admin can read vendors through the existing RLS policy');
SELECT extensions.ok(has_table_privilege('authenticated','public.product_variants','SELECT'),
  'cookie-scoped Admin can read product variants through the existing RLS policy');
SELECT extensions.ok(has_table_privilege('authenticated','public.product_variants','INSERT')
  AND has_table_privilege('authenticated','public.product_variants','UPDATE'),
  'cookie-scoped Admin can create and update product variants through existing RLS policies');
SELECT extensions.ok(NOT (SELECT prosecdef FROM pg_proc
  WHERE oid='public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure),
  'vendor price RPC is SECURITY INVOKER');
SELECT extensions.ok(has_function_privilege('authenticated','public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)','EXECUTE'),
  'authenticated users can reach the guarded vendor price RPC');
SELECT extensions.ok(NOT has_function_privilege('anon','public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)','EXECUTE'),
  'anonymous users cannot execute the vendor price RPC');
SELECT extensions.ok((SELECT proconfig @> ARRAY['search_path=""'] FROM pg_proc
  WHERE oid='public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure),
  'vendor price RPC pins an empty search_path');
SELECT extensions.ok(pg_get_functiondef('public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure)
  LIKE '%p_delivery_fee_paise IS DISTINCT FROM 0%',
  'new vendor rates enforce the active FREE delivery policy');
SELECT extensions.ok(pg_get_functiondef('public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)'::regprocedure)
  LIKE '%public.write_admin_audit_log%',
  'vendor price change is recorded through the guarded Admin audit writer');
SELECT extensions.ok(to_regprocedure('public.set_primary_product_image(uuid)') IS NOT NULL,
  'primary product image RPC exists');
SELECT extensions.ok(NOT (SELECT prosecdef FROM pg_proc
  WHERE oid='public.set_primary_product_image(uuid)'::regprocedure),
  'primary product image RPC is SECURITY INVOKER');
SELECT extensions.ok(has_function_privilege('authenticated','public.set_primary_product_image(uuid)','EXECUTE'),
  'authenticated users can reach the guarded primary image RPC');
SELECT extensions.ok(NOT has_function_privilege('anon','public.set_primary_product_image(uuid)','EXECUTE'),
  'anonymous users cannot execute the primary image RPC');
SELECT extensions.ok(pg_get_functiondef('public.set_primary_product_image(uuid)'::regprocedure)
  LIKE '%public.write_admin_audit_log%',
  'primary image changes are recorded through the guarded Admin audit writer');

-- Use an existing valid current milk rate as a disposable fixture. The test
-- transaction rolls back every inserted rate, image, Auth user and audit row.
CREATE TEMP TABLE p2_price_fixture AS
SELECT vp.id AS old_price_id, vp.vendor_id, vp.product_variant_id, vp.milk_type,
       pv.product_id,
       (SELECT COALESCE(
          pg_catalog.jsonb_agg(pg_catalog.to_jsonb(historical) ORDER BY historical.id),
          '[]'::jsonb
        )
        FROM public.vendor_prices historical
        WHERE historical.vendor_id=vp.vendor_id
          AND historical.product_variant_id=vp.product_variant_id
          AND historical.milk_type=vp.milk_type
          AND NOT historical.is_current) AS historical_snapshot
FROM public.vendor_prices vp
JOIN public.vendors v ON v.id=vp.vendor_id
JOIN public.product_variants pv ON pv.id=vp.product_variant_id
JOIN public.products p ON p.id=pv.product_id
JOIN public.vendor_products vmap
  ON vmap.vendor_id=vp.vendor_id AND vmap.product_id=pv.product_id AND vmap.milk_type=vp.milk_type
WHERE vp.is_current AND vp.effective_to IS NULL AND vp.effective_from <= now()
  AND vp.delivery_fee_paise=0
  AND vp.total_customer_delivery_paise=vp.price_per_delivery_paise
  AND v.is_approved AND pv.is_orderable AND p.is_active
  AND vmap.is_active
  AND p.product_type IN ('standard_milk','canteen_milk')
ORDER BY vp.effective_from DESC
LIMIT 1;
GRANT SELECT ON p2_price_fixture TO authenticated;

-- Create a non-primary image for the same existing product so the RPC must
-- switch primary state, not merely mark the only image.
INSERT INTO public.product_images (id,product_id,image_url,alt_text,is_primary,display_order)
SELECT 'b2222222-2222-4222-8222-222222222222', product_id,
       '/images/p2-admin-regression-image.webp',
       'P2 disposable primary-image regression fixture', false, 9999
FROM p2_price_fixture;

CREATE TEMP TABLE p2_image_fixture AS
SELECT id, product_id
FROM public.product_images
WHERE id='b2222222-2222-4222-8222-222222222222';
GRANT SELECT ON p2_image_fixture TO authenticated;

-- Create the result table as the migration/test owner, then grant only the
-- operations the authenticated RPC caller needs. This avoids relying on
-- authenticated TEMP database privileges.
CREATE TEMP TABLE p2_new_price (new_price_id uuid);
GRANT SELECT, INSERT ON p2_new_price TO authenticated;

-- Provision a disposable confirmed primary Admin identity in this test
-- transaction. The fixed identity is rolled back at the end of the file.
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b1111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'Dairybuy@gmail.com','',now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles
SET role='admin'
WHERE user_id='b1111111-1111-4111-8111-111111111111';

SELECT extensions.ok(EXISTS (SELECT 1 FROM p2_price_fixture),
  'disposable CI catalogue contains an eligible current milk rate fixture');
SELECT extensions.ok(EXISTS (SELECT 1 FROM p2_image_fixture),
  'disposable CI catalogue can create a second product image fixture');

SELECT set_config('request.jwt.claim.sub','b1111111-1111-4111-8111-111111111111',true);
SELECT set_config('request.jwt.claims','{"sub":"b1111111-1111-4111-8111-111111111111","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

INSERT INTO p2_new_price (new_price_id)
SELECT public.set_vendor_price_now(
  vendor_id, product_variant_id, milk_type, 11111, 0
)
FROM p2_price_fixture;

SELECT public.set_primary_product_image(id)
FROM p2_image_fixture;

RESET ROLE;

-- Rate history is immutable: the old row is closed, and the new row becomes
-- the only current row for this vendor/SKU/milk-type tuple.
SELECT extensions.ok((SELECT NOT is_current AND effective_to IS NOT NULL
  FROM public.vendor_prices WHERE id=(SELECT old_price_id FROM p2_price_fixture)),
  'previous current vendor rate is retained and closed with an effective_to timestamp');
SELECT extensions.ok(
  (SELECT COALESCE(
      pg_catalog.jsonb_agg(pg_catalog.to_jsonb(historical) ORDER BY historical.id),
      '[]'::jsonb
    )
    FROM public.vendor_prices historical
    JOIN p2_price_fixture f ON f.vendor_id=historical.vendor_id
      AND f.product_variant_id=historical.product_variant_id AND f.milk_type=historical.milk_type
    WHERE NOT historical.is_current AND historical.id<>f.old_price_id)
  IS NOT DISTINCT FROM (SELECT historical_snapshot FROM p2_price_fixture),
  'pre-existing historical vendor rate rows remain unchanged in every column');
SELECT extensions.ok(NOT EXISTS (
  SELECT 1 FROM public.vendor_prices
  WHERE is_current AND effective_to IS NULL AND delivery_fee_paise<>0
), 'historical non-zero delivery-fee rows are never reactivated as current rates');
SELECT extensions.ok((SELECT is_current AND effective_to IS NULL
  FROM public.vendor_prices WHERE id=(SELECT new_price_id FROM p2_new_price)),
  'new vendor rate becomes the open current version');
SELECT extensions.is((SELECT price_per_delivery_paise FROM public.vendor_prices
  WHERE id=(SELECT new_price_id FROM p2_new_price)),11111,
  'new current rate stores the requested integer-paise per-delivery price');
SELECT extensions.is((SELECT plan_7_day_paise FROM public.vendor_prices
  WHERE id=(SELECT new_price_id FROM p2_new_price)),77777,
  'new rate calculates the seven-day total in integer paise');
SELECT extensions.is((SELECT plan_30_day_paise FROM public.vendor_prices
  WHERE id=(SELECT new_price_id FROM p2_new_price)),333330,
  'new rate calculates the thirty-day base total in integer paise');
SELECT extensions.is((SELECT delivery_fee_paise FROM public.vendor_prices
  WHERE id=(SELECT new_price_id FROM p2_new_price)),0,
  'new rate preserves FREE delivery');
SELECT extensions.is((SELECT total_customer_delivery_paise FROM public.vendor_prices
  WHERE id=(SELECT new_price_id FROM p2_new_price)),11111,
  'customer-facing per-delivery total equals the final rate with no delivery surcharge');
SELECT extensions.is((SELECT count(*)::integer FROM public.vendor_prices vp
  JOIN p2_price_fixture f ON f.vendor_id=vp.vendor_id
    AND f.product_variant_id=vp.product_variant_id AND f.milk_type=vp.milk_type
  WHERE vp.is_current AND vp.effective_to IS NULL),1,
  'exactly one current open rate remains for the vendor SKU and milk type');
SELECT extensions.ok(EXISTS (SELECT 1 FROM public.audit_logs
  WHERE action='vendor_price.set_now'
    AND record_id=(SELECT new_price_id::text FROM p2_new_price)
    AND user_id='b1111111-1111-4111-8111-111111111111'),
  'successful vendor rate replacement writes an audit event for the primary Admin');
SELECT extensions.throws_ok(
  $$SELECT public.set_vendor_price_now(
    (SELECT vendor_id FROM p2_price_fixture),
    (SELECT product_variant_id FROM p2_price_fixture),
    (SELECT milk_type FROM p2_price_fixture),
    12345,1
  )$$,
  '22023',NULL,'new vendor rates reject any non-zero delivery fee');

-- Image switching is atomic: the selected image becomes primary and all other
-- images for that product are demoted.
SELECT extensions.ok((SELECT is_primary FROM public.product_images
  WHERE id='b2222222-2222-4222-8222-222222222222'),
  'selected product image becomes primary');
SELECT extensions.is((SELECT count(*)::integer FROM public.product_images
  WHERE product_id=(SELECT product_id FROM p2_image_fixture) AND is_primary),1,
  'product has exactly one primary image after switching');
SELECT extensions.ok(EXISTS (SELECT 1 FROM public.audit_logs
  WHERE action='product_image.set_primary'
    AND record_id='b2222222-2222-4222-8222-222222222222'
    AND user_id='b1111111-1111-4111-8111-111111111111'),
  'primary image switch writes an audit event for the primary Admin');

-- A normal customer must not be able to invoke either write RPC.
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b3333333-3333-4333-8333-333333333333','authenticated','authenticated',
   'p2-customer@test.invalid','',now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
SELECT set_config('request.jwt.claim.sub','b3333333-3333-4333-8333-333333333333',true);
SELECT set_config('request.jwt.claims','{"sub":"b3333333-3333-4333-8333-333333333333","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.throws_ok(
  $$SELECT public.set_vendor_price_now(
    (SELECT vendor_id FROM p2_price_fixture),
    (SELECT product_variant_id FROM p2_price_fixture),
    (SELECT milk_type FROM p2_price_fixture),
    12345,0
  )$$,
  '42501',NULL,'customer cannot change vendor pricing');
SELECT extensions.throws_ok(
  $$SELECT public.set_primary_product_image('b2222222-2222-4222-8222-222222222222'::uuid)$$,
  '42501',NULL,'customer cannot change a primary product image');
RESET ROLE;

SELECT * FROM extensions.finish();
ROLLBACK;
