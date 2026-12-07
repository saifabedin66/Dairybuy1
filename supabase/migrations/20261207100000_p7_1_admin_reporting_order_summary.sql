-- P7.1: bounded, Primary-Admin-only reporting contract for one-time orders.
-- Placed/created cohort uses created_at in Asia/Kolkata.
-- Delivered cohort uses delivery_date (a business DATE) and delivered status.
-- Subscription package value and COD cash remain separate report domains.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_reporting_order_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL,
  p_order_status text DEFAULT NULL
)
RETURNS TABLE(
  created_order_count bigint,
  created_order_value_paise bigint,
  created_order_payable_paise bigint,
  delivered_order_count bigint,
  delivered_order_value_paise bigint,
  delivered_order_payable_paise bigint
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

  IF p_order_status IS NOT NULL AND p_order_status NOT IN (
    'draft','pending_confirmation','confirmed','processing',
    'out_for_delivery','delivered','cancelled','failed'
  ) THEN
    RAISE EXCEPTION 'Unsupported order status filter'
      USING ERRCODE = '22023';
  END IF;

  v_from := p_from_date::timestamp AT TIME ZONE 'Asia/Kolkata';
  v_to_exclusive := (p_to_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';

  RETURN QUERY
  SELECT
    count(*) FILTER (
      WHERE o.created_at >= v_from AND o.created_at < v_to_exclusive
    )::bigint,
    COALESCE(sum((o.subtotal_paise::bigint + o.delivery_fee_paise::bigint)) FILTER (
      WHERE o.created_at >= v_from AND o.created_at < v_to_exclusive
    ),0)::bigint,
    COALESCE(sum(o.total_paise::bigint) FILTER (
      WHERE o.created_at >= v_from AND o.created_at < v_to_exclusive
    ),0)::bigint,
    count(*) FILTER (
      WHERE o.delivery_date BETWEEN p_from_date AND p_to_date
        AND o.status = 'delivered'
    )::bigint,
    COALESCE(sum((o.subtotal_paise::bigint + o.delivery_fee_paise::bigint)) FILTER (
      WHERE o.delivery_date BETWEEN p_from_date AND p_to_date
        AND o.status = 'delivered'
    ),0)::bigint,
    COALESCE(sum(o.total_paise::bigint) FILTER (
      WHERE o.delivery_date BETWEEN p_from_date AND p_to_date
        AND o.status = 'delivered'
    ),0)::bigint
  FROM public.orders AS o
  WHERE o.order_type = 'one_time'
    AND (o.created_at >= v_from AND o.created_at < v_to_exclusive
      OR o.delivery_date BETWEEN p_from_date AND p_to_date)
    AND (p_service_area_id IS NULL OR o.service_area_id = p_service_area_id)
    AND (p_delivery_slot_id IS NULL OR o.delivery_slot_id = p_delivery_slot_id)
    AND (p_order_status IS NULL OR o.status::text = p_order_status);
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_reporting_order_summary(date,date,uuid,uuid,text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Keep the PostgREST entry point narrow; the private implementation owns auth and validation.
CREATE OR REPLACE FUNCTION public.get_admin_reporting_order_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL,
  p_order_status text DEFAULT NULL
)
RETURNS TABLE(
  created_order_count bigint,
  created_order_value_paise bigint,
  delivered_order_count bigint,
  delivered_order_value_paise bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT * FROM private.get_admin_reporting_order_summary(
    p_from_date,p_to_date,p_service_area_id,p_delivery_slot_id,p_order_status
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_reporting_order_summary(date,date,uuid,uuid,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_reporting_order_summary(date,date,uuid,uuid,text)
  TO authenticated;

COMMENT ON FUNCTION public.get_admin_reporting_order_summary(date,date,uuid,uuid,text) IS
'P7.1 Primary Admin-only aggregate for one-time orders. Created cohort is based on Asia/Kolkata created_at; delivered cohort is based on delivery_date and delivered status. Gross order value is subtotal plus delivery fee; payable total is the post-wallet order total. Excludes subscriptions and does not report COD cash or wallet credits.';

COMMIT;
