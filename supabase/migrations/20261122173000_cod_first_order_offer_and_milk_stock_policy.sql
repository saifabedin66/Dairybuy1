-- Complete the first-order 250 ml offer inside the authoritative COD transaction.
-- Milk is centrally supplied by Dairybuy; only non-milk catalogue products reserve inventory.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  ) INTO v_definition;

  v_old := $old$
  v_inv public.inventory%ROWTYPE;
BEGIN
$old$;
  v_new := $new$
  v_inv public.inventory%ROWTYPE;
  v_offer_selection record;
  v_offer_limit integer;
  v_offer_claim_count integer;
  v_offer_selected boolean := false;
  v_gift_variant_id varchar;
  v_gift_product_name varchar;
  v_gift_variant_name varchar;
  v_gift_brand varchar;
  v_gift_pack_size varchar;
  v_gift_vendor_name varchar;
BEGIN
$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD offer declaration anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $old$
  -- Allocate the single order-level fee to one deterministic snapshot row so
  -- existing row-level total = unit price * quantity + fee constraints remain valid.
$old$;
  v_new := $new$
  -- A customer may opt into the complimentary milk only with a non-empty paid cart.
  -- Serialize offer claims globally so the first-100 cap cannot be exceeded.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('dairybuy:first-order-250ml-offer', 0)
  );

  SELECT s.customer_id, s.milk_type, s.vendor_id
    INTO v_offer_selection
  FROM public.first_order_milk_offer_selections s
  WHERE s.customer_id = v_customer
  FOR UPDATE;

  IF FOUND THEN
    v_offer_selected := true;

    SELECT c.max_claims INTO v_offer_limit
    FROM public.first_order_milk_offer_config c
    WHERE c.id = 1 AND c.is_enabled;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'The complimentary milk offer is not currently available'
        USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.customer_id = v_customer
        AND o.status NOT IN ('cancelled', 'failed')
    ) THEN
      RAISE EXCEPTION 'The complimentary milk offer is only available on your first order'
        USING ERRCODE = '23514';
    END IF;

    SELECT count(*)::integer INTO v_offer_claim_count
    FROM public.first_order_milk_offer_claims;

    IF v_offer_claim_count >= v_offer_limit THEN
      RAISE EXCEPTION 'The first 100 complimentary milk offers have been claimed'
        USING ERRCODE = '23514';
    END IF;

    v_gift_variant_id := CASE v_offer_selection.milk_type
      WHEN 'cow' THEN 'milk-cow-250ml-free'
      WHEN 'buffalo' THEN 'milk-buffalo-250ml-free'
      ELSE NULL
    END;

    SELECT p.name, pv.variant_name, pv.brand, pv.pack_size, v.name
      INTO v_gift_product_name, v_gift_variant_name, v_gift_brand,
           v_gift_pack_size, v_gift_vendor_name
    FROM public.product_variants pv
    JOIN public.products p ON p.id = pv.product_id
    JOIN public.vendors v ON v.id = v_offer_selection.vendor_id
    JOIN public.vendor_products vp
      ON vp.vendor_id = v.id
     AND vp.product_id = p.id
     AND vp.milk_type = v_offer_selection.milk_type
     AND vp.is_active
    WHERE pv.id = v_gift_variant_id
      AND pv.unit_quantity = 0.25
      AND NOT pv.is_orderable
      AND p.is_active
      AND p.product_type = 'standard_milk'
      AND v.is_approved
      AND v.ordering_enabled
      AND (
        (v_offer_selection.milk_type = 'cow' AND p.id = 'milk-cow')
        OR (v_offer_selection.milk_type = 'buffalo' AND p.id = 'milk-buffalo')
      );

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Selected complimentary milk or vendor is no longer available'
        USING ERRCODE = '23514';
    END IF;

    -- Zero-priced gift line: never included in subtotal or delivery-fee calculation.
    INSERT INTO pg_temp.dby_checkout_lines (
      variant_id, vendor_id, milk_type, quantity, litres, unit_price,
      delivery_fee, line_total, product_name, variant_name, brand,
      pack_size, vendor_name, is_milk, one_variant_id, half_variant_id
    ) VALUES (
      v_gift_variant_id, v_offer_selection.vendor_id, v_offer_selection.milk_type,
      1, 0.25, 0, 0, 0, v_gift_product_name, v_gift_variant_name,
      v_gift_brand, v_gift_pack_size, v_gift_vendor_name, true, NULL, NULL
    );
  END IF;

  IF v_offer_selected AND NOT EXISTS (
    SELECT 1 FROM pg_temp.dby_checkout_lines l WHERE l.unit_price > 0
  ) THEN
    RAISE EXCEPTION 'Add at least one paid product to your bag to receive the complimentary 250 ml milk'
      USING ERRCODE = '23514';
  END IF;

  -- Allocate the single order-level fee to one deterministic snapshot row so
  -- existing row-level total = unit price * quantity + fee constraints remain valid.
$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD offer insertion anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $old$
  RETURNING id,public.orders.order_number INTO v_order,v_number;

  -- Aggregate every required pack before locking. All transactions lock inventory rows
$old$;
  v_new := $new$
  RETURNING id,public.orders.order_number INTO v_order,v_number;

  IF v_offer_selected THEN
    INSERT INTO public.first_order_milk_offer_claims (customer_id, order_id, milk_type, vendor_id)
    VALUES (v_customer, v_order, v_offer_selection.milk_type, v_offer_selection.vendor_id);
  END IF;

  -- Aggregate every required pack before locking. All transactions lock inventory rows
$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD offer claim anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $old$
  INSERT INTO pg_temp.dby_required_stock(variant_id,pack_count)
  SELECT required.variant_id, sum(required.pack_count)::integer
  FROM (
    SELECT l.variant_id, l.quantity AS pack_count
    FROM pg_temp.dby_checkout_lines l
    WHERE NOT l.is_milk
    UNION ALL
    -- Preserve the customer's selected SKU per cart line. Do not combine
    -- multiple 500 ml units into a 1 L SKU (or vice versa).
    SELECT l.one_variant_id,
      (pg_catalog.floor(l.litres)::integer * l.quantity) AS pack_count
    FROM pg_temp.dby_checkout_lines l
    WHERE l.is_milk AND pg_catalog.floor(l.litres) > 0
    UNION ALL
    SELECT l.half_variant_id, l.quantity AS pack_count
    FROM pg_temp.dby_checkout_lines l
    WHERE l.is_milk
      AND l.litres - pg_catalog.floor(l.litres) = 0.5
  ) required
  GROUP BY required.variant_id;
$old$;
  v_new := $new$
  INSERT INTO pg_temp.dby_required_stock(variant_id,pack_count)
  SELECT l.variant_id, sum(l.quantity)::integer
  FROM pg_temp.dby_checkout_lines l
  WHERE NOT l.is_milk
  GROUP BY l.variant_id;
$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Milk inventory bypass anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $pattern$SELECT ctid FROM pg_temp\.dby_checkout_lines\s+ORDER BY variant_id,COALESCE\(vendor_id,''\),quantity\s+LIMIT 1$pattern$;
  v_new := $replacement$SELECT ctid FROM pg_temp.dby_checkout_lines WHERE unit_price > 0 ORDER BY variant_id,COALESCE(vendor_id,''),quantity LIMIT 1$replacement$;
  IF pg_catalog.regexp_replace(v_definition, v_old, v_new, 'g') = v_definition THEN
    RAISE EXCEPTION 'Paid line delivery-fee allocation anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.regexp_replace(v_definition, v_old, v_new, 'g');

  EXECUTE v_definition;
END;
$migration$;

-- A cancelled/failed first order releases its offer reservation. Successful and
-- active claims remain counted toward the first-100 limit.
CREATE OR REPLACE FUNCTION private.release_first_order_milk_offer_claim()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.order_type = 'one_time'
     AND NEW.status IN ('cancelled', 'failed')
     AND OLD.status IS DISTINCT FROM NEW.status THEN
    DELETE FROM public.first_order_milk_offer_claims
    WHERE order_id = NEW.id
      AND customer_id = NEW.customer_id;
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.release_first_order_milk_offer_claim()
FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_orders_release_first_order_milk_offer ON public.orders;
CREATE TRIGGER trg_orders_release_first_order_milk_offer
AFTER UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION private.release_first_order_milk_offer_claim();

COMMENT ON FUNCTION private.create_cod_order(uuid,uuid,date,uuid,text) IS
'Atomic one-time COD order creation; validates authenticated ownership, serviceability, cutoff and live pricing; centrally supplied milk skips physical stock reservation; optional first-order 250 ml milk gift is capped at 100 and transactionally claimed; non-milk products retain inventory reservations.';

COMMIT;
