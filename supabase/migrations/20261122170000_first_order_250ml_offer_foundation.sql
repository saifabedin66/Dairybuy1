-- First-order complimentary 250 ml milk offer foundation.
-- The offer remains disabled until transactional COD redemption is deployed and verified.
BEGIN;

CREATE TABLE IF NOT EXISTS public.first_order_milk_offer_config (
  id smallint PRIMARY KEY CHECK (id = 1),
  max_claims integer NOT NULL CHECK (max_claims > 0),
  is_enabled boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.first_order_milk_offer_config (id, max_claims, is_enabled)
VALUES (1, 100, false)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.first_order_milk_offer_selections (
  customer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  milk_type public.milk_type_enum NOT NULL CHECK (milk_type IN ('cow', 'buffalo')),
  vendor_id varchar NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.first_order_milk_offer_claims (
  customer_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL UNIQUE REFERENCES public.orders(id) ON DELETE RESTRICT,
  milk_type public.milk_type_enum NOT NULL CHECK (milk_type IN ('cow', 'buffalo')),
  vendor_id varchar NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.first_order_milk_offer_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.first_order_milk_offer_selections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.first_order_milk_offer_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.first_order_milk_offer_config,
  public.first_order_milk_offer_selections,
  public.first_order_milk_offer_claims
FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.first_order_milk_offer_config,
  public.first_order_milk_offer_selections,
  public.first_order_milk_offer_claims
TO service_role;

-- Dedicated non-catalogue SKUs. They are inserted directly into an order by the
-- trusted checkout transaction and are never purchasable as standalone cart items.
INSERT INTO public.product_variants (
  id, product_id, variant_name, pack_size, pack_unit, unit_quantity,
  purchase_price_paise, sheet_delivery_component_paise, final_price_paise, is_orderable
)
SELECT
  'milk-cow-250ml-free', 'milk-cow', 'Cow Milk 250 ml (Complimentary)',
  '250 ml', 'ml', 0.25, 0, 0, 0, false
WHERE EXISTS (
  SELECT 1 FROM public.products WHERE id = 'milk-cow' AND product_type = 'standard_milk'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.product_variants (
  id, product_id, variant_name, pack_size, pack_unit, unit_quantity,
  purchase_price_paise, sheet_delivery_component_paise, final_price_paise, is_orderable
)
SELECT
  'milk-buffalo-250ml-free', 'milk-buffalo', 'Buffalo Milk 250 ml (Complimentary)',
  '250 ml', 'ml', 0.25, 0, 0, 0, false
WHERE EXISTS (
  SELECT 1 FROM public.products WHERE id = 'milk-buffalo' AND product_type = 'standard_milk'
)
ON CONFLICT (id) DO NOTHING;

DO $assert$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.product_variants WHERE id = 'milk-cow-250ml-free' AND product_id = 'milk-cow' AND unit_quantity = 0.25 AND NOT is_orderable)
     OR NOT EXISTS (SELECT 1 FROM public.product_variants WHERE id = 'milk-buffalo-250ml-free' AND product_id = 'milk-buffalo' AND unit_quantity = 0.25 AND NOT is_orderable) THEN
    RAISE EXCEPTION 'Complimentary milk SKU foundation could not be created safely';
  END IF;
END;
$assert$;

CREATE OR REPLACE FUNCTION private.set_first_order_milk_offer_selection(
  p_milk_type public.milk_type_enum,
  p_vendor_id varchar
)
RETURNS void
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_customer uuid := auth.uid();
  v_limit integer;
  v_claims integer;
  v_product_id varchar;
BEGIN
  IF v_customer IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF p_milk_type IS NULL OR p_milk_type NOT IN ('cow', 'buffalo') OR NULLIF(pg_catalog.btrim(p_vendor_id), '') IS NULL THEN
    RAISE EXCEPTION 'Choose cow or buffalo milk and an available vendor' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dairybuy:first-order-250ml-offer', 0));

  SELECT max_claims INTO v_limit
  FROM public.first_order_milk_offer_config
  WHERE id = 1 AND is_enabled;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The first-order milk offer is not open yet' USING ERRCODE = 'P0001';
  END IF;

  IF EXISTS (SELECT 1 FROM public.orders WHERE customer_id = v_customer) THEN
    RAISE EXCEPTION 'This offer is only available on your first order' USING ERRCODE = '23514';
  END IF;

  SELECT count(*)::integer INTO v_claims FROM public.first_order_milk_offer_claims;
  IF v_claims >= v_limit THEN
    RAISE EXCEPTION 'The first 100 complimentary milk offers have been claimed' USING ERRCODE = '23514';
  END IF;

  v_product_id := CASE p_milk_type WHEN 'cow' THEN 'milk-cow' ELSE 'milk-buffalo' END;
  IF NOT EXISTS (
    SELECT 1
    FROM public.vendors v
    JOIN public.vendor_products vp ON vp.vendor_id = v.id
    WHERE v.id = p_vendor_id
      AND v.is_approved
      AND v.ordering_enabled
      AND vp.product_id = v_product_id
      AND vp.milk_type = p_milk_type
      AND vp.is_active
  ) THEN
    RAISE EXCEPTION 'This vendor is not available for the selected milk type' USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.first_order_milk_offer_selections (customer_id, milk_type, vendor_id, updated_at)
  VALUES (v_customer, p_milk_type, p_vendor_id, pg_catalog.now())
  ON CONFLICT (customer_id) DO UPDATE
    SET milk_type = EXCLUDED.milk_type,
        vendor_id = EXCLUDED.vendor_id,
        updated_at = pg_catalog.now();
END;
$function$;

REVOKE ALL ON FUNCTION private.set_first_order_milk_offer_selection(public.milk_type_enum, varchar)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.set_first_order_milk_offer_selection(public.milk_type_enum, varchar)
TO authenticated;

CREATE OR REPLACE FUNCTION public.set_first_order_milk_offer_selection(
  p_milk_type public.milk_type_enum,
  p_vendor_id varchar
)
RETURNS void
LANGUAGE sql
VOLATILE
SECURITY INVOKER
SET search_path = ''
AS $wrapper$
  SELECT private.set_first_order_milk_offer_selection(p_milk_type, p_vendor_id);
$wrapper$;

REVOKE ALL ON FUNCTION public.set_first_order_milk_offer_selection(public.milk_type_enum, varchar)
FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.set_first_order_milk_offer_selection(public.milk_type_enum, varchar)
TO authenticated;

COMMIT;
