-- Extend the guarded first-order 250 ml gift to the single Canteen Milk Centre.
-- The gift remains zero-priced, non-orderable as a standalone SKU, and is only
-- attached by the trusted COD transaction to an otherwise-paid first order.
BEGIN;

-- The original offer tables intentionally started with cow/buffalo only.
-- Extend both saved selections and claims to the Canteen milk enum value.
ALTER TABLE public.first_order_milk_offer_selections
  DROP CONSTRAINT IF EXISTS first_order_milk_offer_selections_milk_type_check;
ALTER TABLE public.first_order_milk_offer_selections
  ADD CONSTRAINT first_order_milk_offer_selections_milk_type_check
  CHECK (milk_type IN ('cow', 'buffalo', 'canteen'));

ALTER TABLE public.first_order_milk_offer_claims
  DROP CONSTRAINT IF EXISTS first_order_milk_offer_claims_milk_type_check;
ALTER TABLE public.first_order_milk_offer_claims
  ADD CONSTRAINT first_order_milk_offer_claims_milk_type_check
  CHECK (milk_type IN ('cow', 'buffalo', 'canteen'));

INSERT INTO public.product_variants (
  id, product_id, variant_name, pack_size, pack_unit, unit_quantity,
  purchase_price_paise, sheet_delivery_component_paise, final_price_paise, is_orderable
)
SELECT
  'milk-canteen-250ml-free', 'milk-canteen', 'Canteen Milk 250 ml (Complimentary)',
  '250 ml', 'ml', 0.25, 0, 0, 0, false
WHERE EXISTS (
  SELECT 1 FROM public.products
  WHERE id = 'milk-canteen' AND product_type = 'canteen_milk'
)
ON CONFLICT (id) DO NOTHING;

DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.product_variants
    WHERE id = 'milk-canteen-250ml-free'
      AND product_id = 'milk-canteen'
      AND unit_quantity = 0.25
      AND NOT is_orderable
      AND final_price_paise = 0
  ) THEN
    RAISE EXCEPTION 'Canteen complimentary milk SKU could not be created safely';
  END IF;

  -- Extend authenticated selection validation to the one fixed canteen supplier.
  SELECT pg_catalog.pg_get_functiondef(
    'private.set_first_order_milk_offer_selection(public.milk_type_enum,character varying)'::pg_catalog.regprocedure
  ) INTO v_definition;

  v_old := $old$p_milk_type NOT IN ('cow', 'buffalo')$old$;
  v_new := $new$p_milk_type NOT IN ('cow', 'buffalo', 'canteen')$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Offer selection milk-type validation anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $old$v_product_id := CASE p_milk_type WHEN 'cow' THEN 'milk-cow' ELSE 'milk-buffalo' END;$old$;
  v_new := $new$v_product_id := CASE p_milk_type
    WHEN 'cow' THEN 'milk-cow'
    WHEN 'buffalo' THEN 'milk-buffalo'
    ELSE 'milk-canteen'
  END;$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Offer selection product mapping anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $old$AND v.is_approved
      AND v.ordering_enabled
      AND vp.product_id = v_product_id
      AND vp.milk_type = p_milk_type
      AND vp.is_active$old$;
  v_new := $new$AND v.is_approved
      AND v.ordering_enabled
      AND (
        (p_milk_type = 'canteen' AND v.vendor_type = 'canteen_vendor' AND v.id = 'canteen-milk-centre')
        OR (p_milk_type IN ('cow', 'buffalo') AND v.vendor_type = 'milk_vendor')
      )
      AND vp.product_id = v_product_id
      AND vp.milk_type = p_milk_type
      AND vp.is_active$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Offer selection supplier validation anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;

  -- Extend the atomic COD gift insertion without changing its paid-cart guard,
  -- first-order checks, first-100 serialization, or inventory policy.
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_cod_order(uuid,uuid,date,uuid,text)'::pg_catalog.regprocedure
  ) INTO v_definition;

  v_old := $old$v_gift_variant_id := CASE v_offer_selection.milk_type
      WHEN 'cow' THEN 'milk-cow-250ml-free'
      WHEN 'buffalo' THEN 'milk-buffalo-250ml-free'
      ELSE NULL
    END;$old$;
  v_new := $new$v_gift_variant_id := CASE v_offer_selection.milk_type
      WHEN 'cow' THEN 'milk-cow-250ml-free'
      WHEN 'buffalo' THEN 'milk-buffalo-250ml-free'
      WHEN 'canteen' THEN 'milk-canteen-250ml-free'
      ELSE NULL
    END;$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD gift variant mapping anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);

  v_old := $old$AND p.product_type = 'standard_milk'
      AND v.is_approved
      AND v.ordering_enabled
      AND (
        (v_offer_selection.milk_type = 'cow' AND p.id = 'milk-cow')
        OR (v_offer_selection.milk_type = 'buffalo' AND p.id = 'milk-buffalo')
      );$old$;
  v_new := $new$AND (
        (v_offer_selection.milk_type IN ('cow', 'buffalo') AND p.product_type = 'standard_milk')
        OR (v_offer_selection.milk_type = 'canteen' AND p.product_type = 'canteen_milk')
      )
      AND v.is_approved
      AND v.ordering_enabled
      AND (
        (v_offer_selection.milk_type IN ('cow', 'buffalo') AND v.vendor_type = 'milk_vendor')
        OR (v_offer_selection.milk_type = 'canteen' AND v.vendor_type = 'canteen_vendor' AND v.id = 'canteen-milk-centre')
      )
      AND (
        (v_offer_selection.milk_type = 'cow' AND p.id = 'milk-cow')
        OR (v_offer_selection.milk_type = 'buffalo' AND p.id = 'milk-buffalo')
        OR (v_offer_selection.milk_type = 'canteen' AND p.id = 'milk-canteen')
      );$new$;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'COD gift product/supplier validation anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

COMMENT ON FUNCTION private.create_cod_order(uuid,uuid,date,uuid,text) IS
'Atomic one-time COD order creation; validates ownership, serviceability, cutoff and live pricing; optional first-order 250 ml cow, buffalo or canteen milk gift is capped at 100 and transactionally claimed; gift cannot be ordered alone; centrally supplied milk skips physical stock reservation; non-milk products retain inventory reservations.';

COMMIT;
