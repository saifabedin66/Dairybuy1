BEGIN;

-- The existing RLS policies already restrict these records to approved public
-- reads or the primary Admin. Grant the minimum SQL privileges needed by the
-- cookie-scoped Admin pages and actions; RLS remains the authorization layer.
GRANT SELECT ON TABLE public.vendors TO authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.product_variants TO authenticated;

CREATE OR REPLACE FUNCTION public.set_vendor_price_now(
  p_vendor_id text,
  p_product_variant_id text,
  p_milk_type public.milk_type_enum,
  p_price_per_delivery_paise integer,
  p_delivery_fee_paise integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_old public.vendor_prices%ROWTYPE;
  v_old_json jsonb := NULL;
  v_variant public.product_variants%ROWTYPE;
  v_vendor public.vendors%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_total bigint;
  v_new_id uuid;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.has_staff_permission('manage_pricing'::public.staff_permission_enum) THEN
    RAISE EXCEPTION 'Primary Admin authorization required'
      USING ERRCODE = '42501';
  END IF;

  IF p_vendor_id IS NULL OR pg_catalog.btrim(p_vendor_id) = ''
     OR p_product_variant_id IS NULL OR pg_catalog.btrim(p_product_variant_id) = ''
     OR p_milk_type IS NULL
     OR p_price_per_delivery_paise IS NULL OR p_price_per_delivery_paise <= 0
     OR p_delivery_fee_paise IS DISTINCT FROM 0 THEN
    RAISE EXCEPTION 'Vendor, milk SKU and positive price are required; delivery remains free'
      USING ERRCODE = '22023';
  END IF;

  v_total := p_price_per_delivery_paise::bigint;
  IF v_total > 2147483647 OR v_total * 30 > 2147483647 THEN
    RAISE EXCEPTION 'Price or 30-day plan exceeds the supported amount'
      USING ERRCODE = '22003';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_vendor_id || ':' || p_product_variant_id || ':' || p_milk_type::text, 0)
  );

  SELECT v.* INTO v_vendor
  FROM public.vendors v
  WHERE v.id = p_vendor_id
    AND v.is_approved;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vendor must exist and be approved before pricing'
      USING ERRCODE = '23514';
  END IF;

  SELECT pv.* INTO v_variant
  FROM public.product_variants pv
  WHERE pv.id = p_product_variant_id
    AND pv.is_orderable;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Selected product variant must exist and be orderable'
      USING ERRCODE = '23514';
  END IF;

  SELECT p.* INTO v_product
  FROM public.products p
  WHERE p.id = v_variant.product_id
    AND p.is_active;
  IF NOT FOUND OR v_product.product_type NOT IN ('standard_milk','canteen_milk') THEN
    RAISE EXCEPTION 'Vendor pricing can only be set for active milk products'
      USING ERRCODE = '23514';
  END IF;

  IF (v_product.product_type = 'standard_milk'
      AND (p_milk_type NOT IN ('cow','buffalo') OR v_vendor.vendor_type <> 'milk_vendor'))
     OR (v_product.product_type = 'canteen_milk'
      AND (p_milk_type <> 'canteen' OR v_vendor.id <> 'canteen-milk-centre'
           OR v_vendor.vendor_type <> 'canteen_vendor')) THEN
    RAISE EXCEPTION 'Vendor, product and milk type combination is invalid'
      USING ERRCODE = '23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.vendor_products vp
    WHERE vp.vendor_id = p_vendor_id
      AND vp.product_id = v_product.id
      AND vp.milk_type = p_milk_type
      AND vp.is_active
  ) THEN
    RAISE EXCEPTION 'Create an active vendor-product mapping before setting its price'
      USING ERRCODE = '23514';
  END IF;

  SELECT vp.* INTO v_old
  FROM public.vendor_prices vp
  WHERE vp.vendor_id = p_vendor_id
    AND vp.product_variant_id = p_product_variant_id
    AND vp.milk_type = p_milk_type
    AND vp.is_current
    AND vp.effective_to IS NULL
  FOR UPDATE;

  IF FOUND THEN
    v_old_json := pg_catalog.to_jsonb(v_old);
    IF v_now <= v_old.effective_from THEN
      RAISE EXCEPTION 'A new price must have a later effective timestamp than the current price'
        USING ERRCODE = '23514';
    END IF;

    UPDATE public.vendor_prices
    SET is_current = false,
        effective_to = v_now
    WHERE id = v_old.id;
  END IF;

  INSERT INTO public.vendor_prices (
    vendor_id, product_variant_id, milk_type,
    price_per_delivery_paise, plan_7_day_paise, plan_30_day_paise,
    delivery_fee_paise, total_customer_delivery_paise,
    effective_from, effective_to, is_current
  )
  VALUES (
    p_vendor_id, p_product_variant_id, p_milk_type,
    p_price_per_delivery_paise,
    (v_total * 7)::integer,
    (v_total * 30)::integer,
    0,
    v_total::integer,
    v_now, NULL, true
  )
  RETURNING id INTO v_new_id;

  PERFORM public.write_admin_audit_log(
    'vendor_price.set_now',
    'vendor_prices',
    v_new_id::text,
    v_old_json,
    pg_catalog.jsonb_build_object(
      'id', v_new_id,
      'vendor_id', p_vendor_id,
      'product_variant_id', p_product_variant_id,
      'milk_type', p_milk_type,
      'price_per_delivery_paise', p_price_per_delivery_paise,
      'delivery_fee_paise', 0,
      'total_customer_delivery_paise', v_total,
      'plan_7_day_paise', v_total * 7,
      'plan_30_day_paise', v_total * 30,
      'effective_from', v_now,
      'is_current', true
    )
  );

  RETURN v_new_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer)
  TO authenticated;

COMMENT ON FUNCTION public.set_vendor_price_now(text,text,public.milk_type_enum,integer,integer) IS
  'Atomically closes the current vendor rate and records a new immediate rate, calculated 7/30-day totals, and a primary-Admin audit entry. Future-dated scheduling is intentionally unsupported until a scheduler is configured.';


CREATE OR REPLACE FUNCTION public.set_primary_product_image(
  p_image_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_product_id varchar;
  v_old_image jsonb := NULL;
  v_new_image jsonb;
BEGIN
  IF auth.uid() IS NULL
     OR NOT public.has_staff_permission('manage_catalogue'::public.staff_permission_enum) THEN
    RAISE EXCEPTION 'Primary Admin authorization required'
      USING ERRCODE = '42501';
  END IF;

  IF p_image_id IS NULL THEN
    RAISE EXCEPTION 'Product image identifier is required'
      USING ERRCODE = '22023';
  END IF;

  SELECT pi.product_id INTO v_product_id
  FROM public.product_images pi
  WHERE pi.id = p_image_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Product image does not exist'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_product_id, 0)
  );

  SELECT pg_catalog.to_jsonb(pi) INTO v_old_image
  FROM public.product_images pi
  WHERE pi.product_id = v_product_id
    AND pi.is_primary
  FOR UPDATE;

  UPDATE public.product_images
  SET is_primary = false
  WHERE product_id = v_product_id
    AND is_primary;

  UPDATE public.product_images AS target
  SET is_primary = true
  WHERE target.id = p_image_id
    AND target.product_id = v_product_id
  RETURNING pg_catalog.to_jsonb(target) INTO v_new_image;

  IF v_new_image IS NULL THEN
    RAISE EXCEPTION 'Unable to set the selected product image as primary'
      USING ERRCODE = 'P0002';
  END IF;

  PERFORM public.write_admin_audit_log(
    'product_image.set_primary',
    'product_images',
    p_image_id::text,
    v_old_image,
    v_new_image
  );

  RETURN p_image_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.set_primary_product_image(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_primary_product_image(uuid)
  TO authenticated;

COMMENT ON FUNCTION public.set_primary_product_image(uuid) IS
  'Atomically sets one product image as primary for its product and records a primary-Admin audit event.';

COMMIT;
