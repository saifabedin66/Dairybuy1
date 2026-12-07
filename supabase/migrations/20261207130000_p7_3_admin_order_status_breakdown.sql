-- P7.3: status breakdown for one-time orders created in a Kolkata business-date cohort.
-- Values use historical order totals before wallet settlement; this is not a cash report.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_reporting_order_status_breakdown(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  order_status text,
  order_count bigint,
  gross_order_value_paise bigint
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
    RAISE EXCEPTION 'Only Primary Admin can view reporting summaries'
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
  SELECT
    o.status::text,
    count(*)::bigint,
    COALESCE(sum(o.subtotal_paise::bigint + o.delivery_fee_paise::bigint), 0)::bigint
  FROM public.orders AS o
  WHERE o.order_type = 'one_time'
    AND o.created_at >= v_from
    AND o.created_at < v_to_exclusive
    AND (p_service_area_id IS NULL OR o.service_area_id = p_service_area_id)
    AND (p_delivery_slot_id IS NULL OR o.delivery_slot_id = p_delivery_slot_id)
  GROUP BY o.status
  ORDER BY o.status::text;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_admin_reporting_order_status_breakdown(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  order_status text,
  order_count bigint,
  gross_order_value_paise bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT order_status, order_count, gross_order_value_paise
  FROM private.get_admin_reporting_order_status_breakdown(
    p_from_date,p_to_date,p_service_area_id,p_delivery_slot_id
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid) IS
'P7.3 Primary Admin-only current-status breakdown for one-time orders created in the selected Asia/Kolkata business-date cohort. Gross value is subtotal plus delivery fee before wallet settlement; excludes subscriptions and COD cash.';

COMMIT;
