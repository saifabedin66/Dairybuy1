-- P3.3 runtime fix: match cod_collections.status (varchar) to the RPC's
-- declared collection_status text output. PostgreSQL validates RETURN QUERY
-- row types even when the result set is empty.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_my_unhanded_cod_collections()
RETURNS TABLE(
  collection_id uuid,
  order_id uuid,
  order_number text,
  business_date date,
  service_area_id uuid,
  service_area_name text,
  delivery_slot_id uuid,
  delivery_slot text,
  amount_collected_paise integer,
  collection_status text,
  collected_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    o.id,
    o.order_number::text,
    o.delivery_date,
    o.service_area_id,
    sa.name::text,
    o.delivery_slot_id,
    ds.label::text,
    c.amount_collected_paise,
    c.status::text,
    c.collected_at
  FROM public.cod_collections c
  JOIN public.orders o ON o.id = c.order_id
  JOIN public.service_areas sa ON sa.id = o.service_area_id
  JOIN public.delivery_slots ds ON ds.id = o.delivery_slot_id
  JOIN public.delivery_assignment_orders dao ON dao.order_id = o.id
  JOIN public.delivery_assignments da ON da.id = dao.delivery_assignment_id
  WHERE c.collected_by_staff_id = auth.uid()
    AND da.staff_id = auth.uid()
    AND da.delivery_date = o.delivery_date
    AND da.delivery_slot_id = o.delivery_slot_id
    AND da.service_area_id = o.service_area_id
    AND o.status = 'delivered'
    AND o.order_type = 'one_time'
    AND o.payment_method = 'cod'
    AND NOT EXISTS (
      SELECT 1
      FROM public.delivery_cash_handover_items hi
      WHERE hi.collection_id = c.id
    )
  ORDER BY o.delivery_date DESC, c.collected_at DESC;
END;
$function$;

-- CREATE OR REPLACE preserves the existing ACL and SECURITY DEFINER boundary.
-- Reassert the private implementation's deny-by-default API privileges.
REVOKE ALL ON FUNCTION private.get_my_unhanded_cod_collections()
  FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
