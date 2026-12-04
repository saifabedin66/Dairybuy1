-- P3.3 repair: cod_collections.status is varchar(30), while the
-- paginated report RPC contract declares collection_status as text.
-- Cast explicitly so PL/pgSQL RETURN QUERY preserves the declared row type.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_cod_financial_report_page(
  p_from_date date,p_to_date date,p_service_area_id uuid,p_staff_id uuid,
  p_limit integer,p_offset integer
)
RETURNS TABLE(
  order_id uuid,order_number text,business_date date,service_area_id uuid,service_area_name text,
  delivery_slot text,staff_id uuid,staff_name text,collection_id uuid,collection_status text,
  amount_collected_paise integer,order_total_paise integer,variance_paise integer,
  collected_at timestamptz,handover_id uuid,handover_number text,handover_status text,
  handover_expected_paise bigint,handover_received_paise bigint,total_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only owner/admin can view COD financial reports' USING ERRCODE='42501';
  END IF;
  IF p_from_date IS NULL OR p_to_date IS NULL OR p_from_date>p_to_date
     OR p_to_date-p_from_date>366 OR p_limit IS NULL OR p_limit<1 OR p_limit>100
     OR p_offset IS NULL OR p_offset<0 OR p_offset>100000 THEN
    RAISE EXCEPTION 'Valid date range and bounded page parameters are required' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  SELECT o.id,o.order_number::text,o.delivery_date,o.service_area_id,sa.name::text,
    ds.label::text,c.collected_by_staff_id,
    COALESCE(pr.full_name,au.email,'Not recorded')::text,
    c.id,COALESCE(c.status,'not_recorded')::text,COALESCE(c.amount_collected_paise,0),
    o.total_paise,(COALESCE(c.amount_collected_paise,0)-o.total_paise),c.collected_at,
    h.id,h.handover_number,h.status,h.expected_amount_paise,h.received_amount_paise,
    pg_catalog.count(*) OVER() AS total_count
  FROM public.orders o
  JOIN public.service_areas sa ON sa.id=o.service_area_id
  JOIN public.delivery_slots ds ON ds.id=o.delivery_slot_id
  LEFT JOIN public.cod_collections c ON c.order_id=o.id
  LEFT JOIN public.profiles pr ON pr.id=c.collected_by_staff_id
  LEFT JOIN auth.users au ON au.id=c.collected_by_staff_id
  LEFT JOIN public.delivery_cash_handover_items hi ON hi.collection_id=c.id
  LEFT JOIN public.delivery_cash_handovers h ON h.id=hi.handover_id
  WHERE o.order_type='one_time' AND o.payment_method='cod' AND o.status='delivered'
    AND o.delivery_date BETWEEN p_from_date AND p_to_date
    AND (p_service_area_id IS NULL OR o.service_area_id=p_service_area_id)
    AND (p_staff_id IS NULL OR c.collected_by_staff_id=p_staff_id)
  ORDER BY o.delivery_date DESC,c.collected_at DESC NULLS LAST,o.id
  LIMIT p_limit OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
