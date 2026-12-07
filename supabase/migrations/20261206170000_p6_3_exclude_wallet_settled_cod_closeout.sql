-- P6.3 follow-up: exclude wallet-settled orders with no remaining COD receivable.
-- Partial wallet applications remain included at their persisted remaining COD total.
-- Replaces the existing RPC forward-only; historical migration is not rewritten.
-- P6.3: Primary Admin COD closeout summary derived only from persisted
-- one-time COD orders and collection ledger rows. This deliberately does not
-- create a staff cash-custody or handover model.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_cod_closeout_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_staff_id uuid DEFAULT NULL
)
RETURNS TABLE(
  business_date date,
  service_area_id uuid,
  service_area_name text,
  delivery_slot text,
  delivered_order_count bigint,
  collection_recorded_count bigint,
  collection_unrecorded_count bigint,
  collection_verified_count bigint,
  collection_disputed_count bigint,
  expected_total_paise bigint,
  recorded_total_paise bigint,
  verified_total_paise bigint,
  unverified_recorded_total_paise bigint,
  unrecorded_expected_total_paise bigint,
  absolute_collection_variance_paise bigint
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only Primary Admin can view COD closeout summaries'
      USING ERRCODE = '42501';
  END IF;

  IF p_from_date IS NULL OR p_to_date IS NULL OR p_from_date > p_to_date
     OR p_to_date - p_from_date > 366 THEN
    RAISE EXCEPTION 'A valid COD closeout date range of at most 367 calendar days is required'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT
    o.delivery_date,
    o.service_area_id,
    sa.name::text,
    ds.label::text,
    pg_catalog.count(*)::bigint,
    pg_catalog.count(c.id)::bigint,
    pg_catalog.count(*) FILTER (WHERE c.id IS NULL)::bigint,
    pg_catalog.count(*) FILTER (WHERE c.status = 'verified')::bigint,
    pg_catalog.count(*) FILTER (WHERE c.status IN ('disputed','rejected'))::bigint,
    COALESCE(pg_catalog.sum(o.total_paise::bigint),0)::bigint,
    COALESCE(pg_catalog.sum(c.amount_collected_paise::bigint),0)::bigint,
    COALESCE(pg_catalog.sum(CASE WHEN c.status = 'verified'
      THEN c.amount_collected_paise::bigint ELSE 0::bigint END),0)::bigint,
    COALESCE(pg_catalog.sum(CASE WHEN c.id IS NOT NULL AND c.status <> 'verified'
      THEN c.amount_collected_paise::bigint ELSE 0::bigint END),0)::bigint,
    COALESCE(pg_catalog.sum(CASE WHEN c.id IS NULL
      THEN o.total_paise::bigint ELSE 0::bigint END),0)::bigint,
    COALESCE(pg_catalog.sum(CASE WHEN c.id IS NOT NULL
      THEN pg_catalog.abs(c.amount_collected_paise::bigint - o.total_paise::bigint)
      ELSE 0::bigint END),0)::bigint
  FROM public.orders AS o
  JOIN public.service_areas AS sa ON sa.id = o.service_area_id
  JOIN public.delivery_slots AS ds ON ds.id = o.delivery_slot_id
  LEFT JOIN public.cod_collections AS c ON c.order_id = o.id
  WHERE o.order_type = 'one_time'
    AND o.payment_method = 'cod'
    AND o.status = 'delivered'
    AND o.total_paise > 0
    AND o.delivery_date BETWEEN p_from_date AND p_to_date
    AND (p_service_area_id IS NULL OR o.service_area_id = p_service_area_id)
    AND (p_staff_id IS NULL OR c.collected_by_staff_id = p_staff_id)
  GROUP BY o.delivery_date,o.service_area_id,sa.name,ds.label
  ORDER BY o.delivery_date DESC,sa.name,ds.label;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_cod_closeout_summary(date,date,uuid,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_admin_cod_closeout_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_staff_id uuid DEFAULT NULL
)
RETURNS TABLE(
  business_date date,
  service_area_id uuid,
  service_area_name text,
  delivery_slot text,
  delivered_order_count bigint,
  collection_recorded_count bigint,
  collection_unrecorded_count bigint,
  collection_verified_count bigint,
  collection_disputed_count bigint,
  expected_total_paise bigint,
  recorded_total_paise bigint,
  verified_total_paise bigint,
  unverified_recorded_total_paise bigint,
  unrecorded_expected_total_paise bigint,
  absolute_collection_variance_paise bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT * FROM private.get_admin_cod_closeout_summary(
    p_from_date,p_to_date,p_service_area_id,p_staff_id
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_cod_closeout_summary(date,date,uuid,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_cod_closeout_summary(date,date,uuid,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.get_admin_cod_closeout_summary(date,date,uuid,uuid) IS
'Primary Admin-only COD closeout totals grouped by Kolkata delivery date, service area and slot. Reads persisted one-time COD orders and collection records; does not mutate payments or create staff cash custody.';

COMMIT;
