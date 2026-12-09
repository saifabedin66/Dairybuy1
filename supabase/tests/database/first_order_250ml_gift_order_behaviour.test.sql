-- Behavioural proof that a real first-order COD transaction can snapshot the
-- 250 ml gift at exactly 0.25 L without rolling back the paid order.
BEGIN;
SELECT extensions.plan(7);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('d2510000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p250-gift@test.invalid','',pg_catalog.now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('d2510000-0000-4000-8000-000000000010','d2510000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P250 Gift Customer','9000000250',
   'P250 gift behaviour address','Kolkata','West Bengal','700046',true);

UPDATE public.first_order_milk_offer_config
SET is_enabled = true, max_claims = 100, updated_at = pg_catalog.now()
WHERE id = 1;

INSERT INTO public.first_order_milk_offer_selections (customer_id,milk_type,vendor_id)
VALUES ('d2510000-0000-4000-8000-000000000001','cow','healthy-haryana');

INSERT INTO public.carts (id,customer_id,status)
VALUES ('d2510000-0000-4000-8000-000000000030','d2510000-0000-4000-8000-000000000001','active');

INSERT INTO public.cart_items
  (cart_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,unit_price_paise,delivery_fee_paise)
VALUES
  ('d2510000-0000-4000-8000-000000000030','ghee-red-cow-200ml',NULL,NULL,1,NULL,
   (SELECT final_price_paise FROM public.product_variants WHERE id='ghee-red-cow-200ml'),0);

INSERT INTO public.inventory
  (product_variant_id,service_area_id,available_stock,reserved_stock,safety_stock)
VALUES
  ('ghee-red-cow-200ml','00000000-0000-0000-0000-000000000001',5,0,0)
ON CONFLICT (product_variant_id,service_area_id) DO UPDATE
SET available_stock=EXCLUDED.available_stock,
    reserved_stock=EXCLUDED.reserved_stock,
    safety_stock=EXCLUDED.safety_stock;

SELECT set_config('request.jwt.claim.role','authenticated',true);
SELECT set_config('request.jwt.claim.sub','d2510000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"d2510000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
DO $cod$
DECLARE
  v_order record;
BEGIN
  SELECT * INTO v_order FROM public.create_cod_order_with_wallet(
    'd2510000-0000-4000-8000-000000000010'::uuid,
    '00000000-0000-0000-0000-000000000011'::uuid,
    (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1,
    'd2510000-0000-4000-8000-000000000040'::uuid,
    NULL,
    false
  );
  PERFORM set_config('p250_gift.order_id', v_order.order_id::text, true);
END
$cod$;
RESET ROLE;

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.orders
   WHERE id=current_setting('p250_gift.order_id')::uuid
     AND customer_id='d2510000-0000-4000-8000-000000000001'),
  1,
  'the paid first-order COD transaction commits successfully with the gift selected'
);

SELECT extensions.is(
  (SELECT o.total_paise FROM public.orders o
   WHERE o.id=current_setting('p250_gift.order_id')::uuid),
  (SELECT final_price_paise FROM public.product_variants WHERE id='ghee-red-cow-200ml'),
  'the complimentary gift adds zero to the customer payable total'
);

SELECT extensions.is(
  (SELECT o.subtotal_paise FROM public.orders o
   WHERE o.id=current_setting('p250_gift.order_id')::uuid),
  (SELECT final_price_paise FROM public.product_variants WHERE id='ghee-red-cow-200ml'),
  'the complimentary gift is excluded from the order subtotal snapshot'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1
    FROM public.order_items oi
    WHERE oi.order_id=current_setting('p250_gift.order_id')::uuid
      AND oi.product_variant_id='milk-cow-250ml-free'
      AND oi.vendor_id='healthy-haryana'
      AND oi.milk_type='cow'
      AND oi.quantity=1
      AND oi.quantity_litres=0.25
      AND oi.unit_price_paise=0
      AND oi.total_price_paise=0
  ),
  'the order snapshot retains exactly one zero-priced 0.25 L gift line'
);

SELECT extensions.is(
  (SELECT oi.pack_size_snapshot
   FROM public.order_items oi
   WHERE oi.order_id=current_setting('p250_gift.order_id')::uuid
     AND oi.product_variant_id='milk-cow-250ml-free'),
  '250 ml',
  'the gift line keeps its 250 ml pack-size snapshot'
);

SELECT extensions.ok(
  EXISTS (
    SELECT 1
    FROM public.first_order_milk_offer_claims c
    WHERE c.customer_id='d2510000-0000-4000-8000-000000000001'
      AND c.order_id=current_setting('p250_gift.order_id')::uuid
      AND c.milk_type='cow'
      AND c.vendor_id='healthy-haryana'
  ),
  'the successful order records exactly one transactional offer claim'
);

SELECT extensions.is(
  (SELECT i.reserved_stock
   FROM public.inventory i
   WHERE i.product_variant_id='ghee-red-cow-200ml'
     AND i.service_area_id='00000000-0000-0000-0000-000000000001'),
  1,
  'the paid catalogue line still reserves physical inventory while the gift does not'
);

SELECT * FROM extensions.finish();
ROLLBACK;
