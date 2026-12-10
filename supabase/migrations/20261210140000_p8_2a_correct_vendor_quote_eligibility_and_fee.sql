-- P8.2-A: correct the P8.1 quote against the prepaid day ledger and
-- the product-only / max-once delivery-fee pricing contract.
BEGIN;

DROP FUNCTION IF EXISTS public.quote_subscription_item_vendor_change(uuid,uuid,varchar,date);
DROP FUNCTION IF EXISTS private.quote_subscription_item_vendor_change(uuid,uuid,varchar,date);

CREATE FUNCTION private.quote_subscription_item_vendor_change(
  p_subscription_id uuid,
  p_subscription_item_id uuid,
  p_new_vendor_id varchar,
  p_effective_from date
)
RETURNS TABLE(
  subscription_id uuid,
  subscription_item_id uuid,
  old_vendor_id varchar,
  new_vendor_id varchar,
  effective_from date,
  old_product_price_paise integer,
  new_product_price_paise integer,
  old_delivery_fee_candidate_paise integer,
  new_delivery_fee_candidate_paise integer,
  old_basket_delivery_fee_paise integer,
  new_basket_delivery_fee_paise integer,
  quantity integer,
  eligible_delivery_count integer,
  difference_per_delivery_paise bigint,
  total_difference_paise bigint,
  settlement_direction text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_item public.subscription_items%ROWTYPE;
  v_product public.products%ROWTYPE;
  v_vendor public.vendors%ROWTYPE;
  v_old_vendor varchar(100);
  v_half public.product_variants%ROWTYPE;
  v_one public.product_variants%ROWTYPE;
  v_half_base integer;
  v_half_fee integer;
  v_half_total integer;
  v_one_base integer;
  v_one_fee integer;
  v_one_total integer;
  v_count bigint;
  v_new_product integer;
  v_new_fee integer;
  v_old_basket_fee integer;
  v_new_basket_fee integer;
  v_eligible integer;
  v_difference bigint;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;
  IF p_subscription_id IS NULL OR p_subscription_item_id IS NULL
     OR p_new_vendor_id IS NULL OR p_effective_from IS NULL THEN
    RAISE EXCEPTION 'Subscription, item, vendor and effective date are required' USING ERRCODE='22023';
  END IF;

  SELECT s.* INTO v_sub
  FROM public.subscriptions s
  WHERE s.id=p_subscription_id
    AND (s.customer_id=v_actor OR private.is_admin_or_owner());
  IF NOT FOUND OR v_sub.status<>'active' THEN
    RAISE EXCEPTION 'Only an active owned subscription can be repriced' USING ERRCODE='23514';
  END IF;
  IF v_sub.billing_model<>'prepaid_package_cod' THEN
    RAISE EXCEPTION 'Legacy subscriptions do not have a complete prepaid day ledger; vendor repricing is unavailable' USING ERRCODE='23514';
  END IF;
  IF p_effective_from < (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1
     OR p_effective_from > v_sub.end_date THEN
    RAISE EXCEPTION 'Vendor change must start on a future subscription date' USING ERRCODE='23514';
  END IF;

  SELECT i.* INTO v_item
  FROM public.subscription_items i
  WHERE i.id=p_subscription_item_id AND i.subscription_id=v_sub.id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription item not found' USING ERRCODE='P0002';
  END IF;
  IF v_item.vendor_id IS NULL OR v_item.quantity_litres IS NULL THEN
    RAISE EXCEPTION 'Only subscribed milk items with a vendor and volume can be repriced' USING ERRCODE='23514';
  END IF;

  SELECT c.new_vendor_id INTO v_old_vendor
  FROM public.subscription_item_vendor_changes c
  WHERE c.subscription_item_id=v_item.id AND c.effective_from<=p_effective_from
  ORDER BY c.effective_from DESC LIMIT 1;
  v_old_vendor := COALESCE(v_old_vendor,v_item.vendor_id);
  IF v_old_vendor IS NULL OR v_old_vendor=p_new_vendor_id THEN
    RAISE EXCEPTION 'Replacement vendor must differ from the scheduled vendor' USING ERRCODE='23514';
  END IF;

  SELECT p.* INTO v_product
  FROM public.product_variants pv
  JOIN public.products p ON p.id=pv.product_id
  WHERE pv.id=v_item.product_variant_id;
  IF NOT FOUND OR v_product.product_type NOT IN ('standard_milk','canteen_milk') THEN
    RAISE EXCEPTION 'Only subscribed milk products can be repriced' USING ERRCODE='23514';
  END IF;

  SELECT v.* INTO v_vendor
  FROM public.vendors v
  WHERE v.id=p_new_vendor_id AND v.is_approved AND v.ordering_enabled;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.vendor_products vp
    WHERE vp.vendor_id=p_new_vendor_id AND vp.product_id=v_product.id
      AND vp.milk_type=v_item.milk_type AND vp.is_active
  ) THEN
    RAISE EXCEPTION 'Replacement vendor is not approved for this milk product/type' USING ERRCODE='23514';
  END IF;
  IF (v_product.product_type='standard_milk' AND v_vendor.vendor_type<>'milk_vendor')
     OR (v_product.product_type='canteen_milk' AND
       (v_vendor.vendor_type<>'canteen_vendor' OR p_new_vendor_id<>'canteen-milk-centre')) THEN
    RAISE EXCEPTION 'Replacement vendor type does not match the subscribed milk product' USING ERRCODE='23514';
  END IF;

  SELECT pv.* INTO v_half FROM public.product_variants pv
  WHERE pv.product_id=v_product.id AND pv.unit_quantity=0.5 AND pv.is_orderable
  ORDER BY pv.id LIMIT 1;
  SELECT pv.* INTO v_one FROM public.product_variants pv
  WHERE pv.product_id=v_product.id AND pv.unit_quantity=1 AND pv.is_orderable
  ORDER BY pv.id LIMIT 1;
  IF v_half.id IS NULL OR v_one.id IS NULL THEN
    RAISE EXCEPTION 'Replacement vendor requires orderable 500 ml and 1 L price variants' USING ERRCODE='23514';
  END IF;

  SELECT pg_catalog.count(*),pg_catalog.min(vp.price_per_delivery_paise),
         pg_catalog.min(vp.delivery_fee_paise),pg_catalog.min(vp.total_customer_delivery_paise)
  INTO v_count,v_half_base,v_half_fee,v_half_total
  FROM public.vendor_prices vp
  WHERE vp.vendor_id=p_new_vendor_id AND vp.product_variant_id=v_half.id
    AND vp.milk_type=v_item.milk_type AND vp.is_current AND vp.effective_to IS NULL
    AND vp.effective_from<=pg_catalog.now();
  IF v_count<>1 OR v_half_total IS DISTINCT FROM (v_half_base+v_half_fee) THEN
    RAISE EXCEPTION 'Replacement vendor 500 ml pricing is missing or ambiguous' USING ERRCODE='23514';
  END IF;

  SELECT pg_catalog.count(*),pg_catalog.min(vp.price_per_delivery_paise),
         pg_catalog.min(vp.delivery_fee_paise),pg_catalog.min(vp.total_customer_delivery_paise)
  INTO v_count,v_one_base,v_one_fee,v_one_total
  FROM public.vendor_prices vp
  WHERE vp.vendor_id=p_new_vendor_id AND vp.product_variant_id=v_one.id
    AND vp.milk_type=v_item.milk_type AND vp.is_current AND vp.effective_to IS NULL
    AND vp.effective_from<=pg_catalog.now();
  IF v_count<>1 OR v_one_total IS DISTINCT FROM (v_one_base+v_one_fee) THEN
    RAISE EXCEPTION 'Replacement vendor 1 L pricing is missing or ambiguous' USING ERRCODE='23514';
  END IF;

  -- subscription_items.price_per_delivery_paise is product-only. The delivery
  -- fee is a separate candidate, and the maximum candidate is charged once
  -- across the subscription basket (never once per pack or once per item).
  IF v_item.quantity_litres=0.5 THEN
    v_new_product:=v_half_base;
    v_new_fee:=v_half_fee;
  ELSE
    v_new_product:=(pg_catalog.floor(v_item.quantity_litres)::integer*v_one_base)
      + CASE WHEN v_item.quantity_litres-pg_catalog.floor(v_item.quantity_litres)=0.5
             THEN v_half_base ELSE 0 END;
    v_new_fee:=v_one_fee;
  END IF;
  IF v_new_product<=0 OR v_new_product::bigint*v_item.quantity>2147483647 THEN
    RAISE EXCEPTION 'Replacement vendor product price exceeds supported limits' USING ERRCODE='22003';
  END IF;

  SELECT COALESCE(pg_catalog.max(i.delivery_fee_per_delivery_paise),0)
  INTO v_old_basket_fee
  FROM public.subscription_items i
  WHERE i.subscription_id=v_sub.id;

  SELECT COALESCE(pg_catalog.max(
    CASE WHEN i.id=v_item.id THEN v_new_fee
         ELSE COALESCE(i.delivery_fee_per_delivery_paise,0) END
  ),0)
  INTO v_new_basket_fee
  FROM public.subscription_items i
  WHERE i.subscription_id=v_sub.id;

  -- The effective date itself must still be an ungenerated package day.
  -- The daily scheduler creates an order and freezes its vendor snapshot in the
  -- same transaction; any existing delivery row is therefore no longer repricable.
  IF NOT EXISTS (
    SELECT 1 FROM public.subscription_day_allocations a
    WHERE a.subscription_id=v_sub.id
      AND a.delivery_date=p_effective_from
      AND a.status='scheduled'
      AND a.refunded_amount_paise=0
      AND NOT EXISTS (
        SELECT 1 FROM public.subscription_deliveries d
        WHERE d.subscription_id=a.subscription_id AND d.delivery_date=a.delivery_date
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.subscription_skip_records sr
        WHERE sr.subscription_id=a.subscription_id AND sr.skip_date=a.delivery_date
      )
  ) THEN
    RAISE EXCEPTION 'Selected effective date has already been generated, skipped or is not eligible; choose a later package day' USING ERRCODE='23514';
  END IF;

  -- Prepaid subscriptions have one immutable allocation row for each purchased
  -- package day. Count only package days whose delivery/order has not been
  -- generated yet; generated orders already carry a frozen vendor snapshot.
  SELECT pg_catalog.count(*)::integer INTO v_eligible
  FROM public.subscription_day_allocations a
  WHERE a.subscription_id=v_sub.id
    AND a.delivery_date>=p_effective_from
    AND a.status='scheduled'
    AND a.refunded_amount_paise=0
    AND NOT EXISTS (
      SELECT 1 FROM public.subscription_deliveries d
      WHERE d.subscription_id=a.subscription_id AND d.delivery_date=a.delivery_date
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.subscription_skip_records sr
      WHERE sr.subscription_id=a.subscription_id AND sr.skip_date=a.delivery_date
    );

  IF v_eligible=0 THEN
    RAISE EXCEPTION 'No eligible prepaid scheduled days remain from the selected effective date' USING ERRCODE='23514';
  END IF;

  v_difference:=
    ((v_new_product::bigint-v_item.price_per_delivery_paise::bigint)*v_item.quantity::bigint)
    + (v_new_basket_fee::bigint-v_old_basket_fee::bigint);

  RETURN QUERY SELECT
    v_sub.id,v_item.id,v_old_vendor,p_new_vendor_id,p_effective_from,
    v_item.price_per_delivery_paise,v_new_product,
    COALESCE(v_item.delivery_fee_per_delivery_paise,0),v_new_fee,
    v_old_basket_fee,v_new_basket_fee,v_item.quantity,v_eligible,
    v_difference,v_difference*v_eligible,
    CASE WHEN v_difference>0 THEN 'customer_pays'
         WHEN v_difference<0 THEN 'wallet_credit_after_admin_approval'
         ELSE 'no_settlement' END;
END;
$function$;

REVOKE ALL ON FUNCTION private.quote_subscription_item_vendor_change(uuid,uuid,varchar,date)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.quote_subscription_item_vendor_change(
  p_subscription_id uuid,
  p_subscription_item_id uuid,
  p_new_vendor_id varchar,
  p_effective_from date
)
RETURNS TABLE(
  subscription_id uuid,
  subscription_item_id uuid,
  old_vendor_id varchar,
  new_vendor_id varchar,
  effective_from date,
  old_product_price_paise integer,
  new_product_price_paise integer,
  old_delivery_fee_candidate_paise integer,
  new_delivery_fee_candidate_paise integer,
  old_basket_delivery_fee_paise integer,
  new_basket_delivery_fee_paise integer,
  quantity integer,
  eligible_delivery_count integer,
  difference_per_delivery_paise bigint,
  total_difference_paise bigint,
  settlement_direction text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.quote_subscription_item_vendor_change(
    p_subscription_id,p_subscription_item_id,p_new_vendor_id,p_effective_from
  );
$function$;

REVOKE ALL ON FUNCTION public.quote_subscription_item_vendor_change(uuid,uuid,varchar,date)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.quote_subscription_item_vendor_change(uuid,uuid,varchar,date)
  TO authenticated;

COMMENT ON FUNCTION public.quote_subscription_item_vendor_change(uuid,uuid,varchar,date) IS
'Read-only subscription vendor repricing quote. Uses prepaid day allocations, excludes ineligible delivery states, prices product and one maximum basket delivery fee separately, and performs no settlement or vendor activation.';

COMMIT;
