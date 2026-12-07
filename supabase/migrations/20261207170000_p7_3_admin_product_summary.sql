-- P7.3: product mix from immutable order-line and subscription-item snapshots.
-- One-time sales use the order creation cohort; subscription products use the subscription
-- creation cohort and are reported as per-delivery baseline values, never multiplied into
-- package totals or counted again from generated subscription delivery orders.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_reporting_product_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  sales_channel text,
  product_name text,
  variant_name text,
  pack_size text,
  line_count bigint,
  item_quantity bigint,
  quantity_litres numeric,
  line_value_paise bigint,
  fallback_value_line_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_from timestamptz;
  v_to_exclusive timestamptz;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only Primary Admin can view product reporting summaries'
      USING ERRCODE = '42501';
  END IF;

  IF p_from_date IS NULL OR p_to_date IS NULL
     OR p_from_date > p_to_date OR p_to_date - p_from_date > 366 THEN
    RAISE EXCEPTION 'A valid reporting date range of at most 367 calendar days is required'
      USING ERRCODE = '22023';
  END IF;

  v_from := p_from_date::timestamp AT TIME ZONE 'Asia/Kolkata';
  v_to_exclusive := (p_to_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';

  RETURN QUERY
  WITH product_lines AS (
    SELECT
      'one_time'::text AS sales_channel,
      COALESCE(NULLIF(pg_catalog.btrim(oi.product_name_snapshot),''),'Historical product name unavailable')::text AS product_name,
      COALESCE(NULLIF(pg_catalog.btrim(oi.variant_name_snapshot),''),'Historical variant unavailable')::text AS variant_name,
      NULLIF(pg_catalog.btrim(oi.pack_size_snapshot),'')::text AS pack_size,
      count(*)::bigint AS line_count,
      sum(oi.quantity)::bigint AS item_quantity,
      COALESCE(sum(COALESCE(oi.quantity_litres,0) * oi.quantity),0)::numeric AS quantity_litres,
      COALESCE(sum(GREATEST(oi.total_price_paise::bigint - oi.delivery_fee_paise::bigint,0)),0)::bigint AS line_value_paise,
      0::bigint AS fallback_value_line_count
    FROM public.order_items AS oi
    JOIN public.orders AS o ON o.id = oi.order_id
    WHERE o.order_type = 'one_time'
      AND o.created_at >= v_from
      AND o.created_at < v_to_exclusive
      AND (p_service_area_id IS NULL OR o.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR o.delivery_slot_id = p_delivery_slot_id)
    GROUP BY 1,2,3,4

    UNION ALL

    SELECT
      'subscription_per_delivery'::text AS sales_channel,
      COALESCE(NULLIF(pg_catalog.btrim(si.product_name_snapshot),''),'Historical product name unavailable')::text AS product_name,
      COALESCE(NULLIF(pg_catalog.btrim(si.variant_name_snapshot),''),'Historical variant unavailable')::text AS variant_name,
      NULL::text AS pack_size,
      count(*)::bigint AS line_count,
      sum(si.quantity)::bigint AS item_quantity,
      COALESCE(sum(COALESCE(si.quantity_litres,0) * si.quantity),0)::numeric AS quantity_litres,
      COALESCE(sum(COALESCE(
        si.line_total_paise::bigint,
        si.price_per_delivery_paise::bigint * si.quantity::bigint
      )),0)::bigint AS line_value_paise,
      count(*) FILTER (WHERE si.line_total_paise IS NULL)::bigint AS fallback_value_line_count
    FROM public.subscription_items AS si
    JOIN public.subscriptions AS s ON s.id = si.subscription_id
    WHERE s.created_at >= v_from
      AND s.created_at < v_to_exclusive
      AND s.status::text <> 'pending_payment'
      AND (p_service_area_id IS NULL OR s.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR s.delivery_slot_id = p_delivery_slot_id)
    GROUP BY 1,2,3,4
  )
  SELECT
    product_lines.sales_channel,
    product_lines.product_name,
    product_lines.variant_name,
    product_lines.pack_size,
    product_lines.line_count,
    product_lines.item_quantity,
    product_lines.quantity_litres,
    product_lines.line_value_paise,
    product_lines.fallback_value_line_count
  FROM product_lines
  ORDER BY product_lines.sales_channel,product_lines.product_name,
           product_lines.variant_name,product_lines.pack_size NULLS LAST
  LIMIT 501;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_reporting_product_summary(date,date,uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_admin_reporting_product_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  sales_channel text,
  product_name text,
  variant_name text,
  pack_size text,
  line_count bigint,
  item_quantity bigint,
  quantity_litres numeric,
  line_value_paise bigint,
  fallback_value_line_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT
    sales_channel,
    product_name,
    variant_name,
    pack_size,
    line_count,
    item_quantity,
    quantity_litres,
    line_value_paise,
    fallback_value_line_count
  FROM private.get_admin_reporting_product_summary(
    p_from_date,p_to_date,p_service_area_id,p_delivery_slot_id
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_reporting_product_summary(date,date,uuid,uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_reporting_product_summary(date,date,uuid,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.get_admin_reporting_product_summary(date,date,uuid,uuid) IS
'Primary Admin-only product mix summary. One-time values use immutable order-item totals from the order created_at cohort. Subscription values are frozen per-delivery line values from subscription-item snapshots in the subscription created_at cohort; they are not full-package cash or repeated generated delivery sales. Pending-payment subscription intents are excluded. Money is integer paise; no current catalogue prices or customer PII are read.';

COMMIT;
