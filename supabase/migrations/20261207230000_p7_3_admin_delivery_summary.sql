-- P7.3: bounded delivery outcome report across one-time and subscription deliveries.
-- Keep source channels separate: subscription-generated orders are not one-time deliveries.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_reporting_delivery_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  sales_channel text,
  delivery_status text,
  delivery_count bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only Primary Admin can view delivery reporting summaries'
      USING ERRCODE = '42501';
  END IF;

  IF p_from_date IS NULL OR p_to_date IS NULL
     OR p_from_date > p_to_date OR p_to_date - p_from_date > 366 THEN
    RAISE EXCEPTION 'A valid reporting date range of at most 367 calendar days is required'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH delivery_rows AS (
    SELECT
      'one_time'::text AS sales_channel,
      o.status::text AS delivery_status,
      count(*)::bigint AS delivery_count
    FROM public.orders AS o
    WHERE o.order_type = 'one_time'
      AND o.delivery_date BETWEEN p_from_date AND p_to_date
      AND (p_service_area_id IS NULL OR o.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR o.delivery_slot_id = p_delivery_slot_id)
    GROUP BY o.status

    UNION ALL

    SELECT
      'subscription'::text AS sales_channel,
      d.status::text AS delivery_status,
      count(*)::bigint AS delivery_count
    FROM public.subscription_deliveries AS d
    JOIN public.subscriptions AS s ON s.id = d.subscription_id
    WHERE d.delivery_date BETWEEN p_from_date AND p_to_date
      AND (p_service_area_id IS NULL OR s.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR d.delivery_slot_id = p_delivery_slot_id)
    GROUP BY d.status
  )
  SELECT delivery_rows.sales_channel, delivery_rows.delivery_status, delivery_rows.delivery_count
  FROM delivery_rows
  ORDER BY delivery_rows.sales_channel, delivery_rows.delivery_status;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_reporting_delivery_summary(date,date,uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_admin_reporting_delivery_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  sales_channel text,
  delivery_status text,
  delivery_count bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT sales_channel, delivery_status, delivery_count
  FROM private.get_admin_reporting_delivery_summary(
    p_from_date,p_to_date,p_service_area_id,p_delivery_slot_id
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_reporting_delivery_summary(date,date,uuid,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.get_admin_reporting_delivery_summary(date,date,uuid,uuid) IS
'Primary Admin-only delivery outcomes by delivery_date, service area and slot. One-time orders and subscription delivery rows are reported separately. Order status values and subscription delivery status values retain their source semantics; skipped is not recast as cancelled. No customer PII or financial collection claims are returned.';

COMMIT;
