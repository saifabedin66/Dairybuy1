-- P4.4: expose bounded, read-only physical reservations to the Primary Admin.
CREATE OR REPLACE FUNCTION public.get_admin_inventory_reservations(
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_status text DEFAULT NULL,
  p_service_area_id uuid DEFAULT NULL
)
RETURNS TABLE(
  order_id uuid,
  order_number text,
  delivery_date date,
  delivery_slot_label text,
  inventory_id uuid,
  product_variant_id varchar,
  product_label text,
  service_area_name text,
  initial_reserved_units integer,
  released_units integer,
  fulfilled_units integer,
  active_reserved_units integer,
  order_status text,
  has_duplicate_movements boolean,
  has_more boolean
)
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only the Primary Admin can view inventory reservations' USING ERRCODE='42501';
  END IF;

  IF p_limit IS NULL OR p_limit<1 OR p_limit>100
     OR p_offset IS NULL OR p_offset<0 OR p_offset>10000 THEN
    RAISE EXCEPTION 'Reservation page size or offset is outside the allowed range' USING ERRCODE='22023';
  END IF;
  IF p_status IS NOT NULL
     AND p_status NOT IN ('pending_confirmation','confirmed','processing','out_for_delivery') THEN
    RAISE EXCEPTION 'Reservation status filter must be an active order status' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  WITH movement_balances AS (
    SELECT im.inventory_id,im.reference_id,
      COALESCE(SUM(im.change_amount) FILTER (WHERE im.movement_type='order_reservation'),0)::integer
        AS initial_reserved_units,
      COALESCE(-SUM(im.change_amount) FILTER (WHERE im.movement_type='order_reservation_release'),0)::integer
        AS released_units,
      COALESCE(-SUM(im.change_amount) FILTER (WHERE im.movement_type='order_fulfilled'),0)::integer
        AS fulfilled_units,
      COALESCE(SUM(im.change_amount),0)::integer AS active_reserved_units,
      (count(*) FILTER (WHERE im.movement_type='order_reservation')>1
        OR count(*) FILTER (WHERE im.movement_type='order_reservation_release')>1
        OR count(*) FILTER (WHERE im.movement_type='order_fulfilled')>1) AS has_duplicate_movements
    FROM public.inventory_movements im
    WHERE im.movement_type IN ('order_reservation','order_reservation_release','order_fulfilled')
    GROUP BY im.inventory_id,im.reference_id
    HAVING COALESCE(SUM(im.change_amount),0)>0
  ), reservation_rows AS (
    SELECT o.id AS order_id,o.order_number::text AS order_number,o.delivery_date,
      ds.label::text AS delivery_slot_label,i.id AS inventory_id,i.product_variant_id,
      COALESCE(
        NULLIF(pg_catalog.concat_ws(' ',snapshot.brand_snapshot,snapshot.product_name_snapshot,
          snapshot.variant_name_snapshot,snapshot.pack_size_snapshot),''),
        'SKU '||i.product_variant_id
      )::text AS product_label,
      sa.name::text AS service_area_name,b.initial_reserved_units,b.released_units,b.fulfilled_units,
      b.active_reserved_units,o.status::text AS order_status,b.has_duplicate_movements
    FROM movement_balances b
    JOIN public.orders o ON o.id::text=b.reference_id
    JOIN public.inventory i ON i.id=b.inventory_id
    JOIN public.product_variants pv ON pv.id=i.product_variant_id
    JOIN public.products p ON p.id=pv.product_id
    JOIN public.service_areas sa ON sa.id=o.service_area_id
    JOIN public.delivery_slots ds ON ds.id=o.delivery_slot_id
    LEFT JOIN LATERAL (
      SELECT oi.brand_snapshot,oi.product_name_snapshot,oi.variant_name_snapshot,oi.pack_size_snapshot
      FROM public.order_items oi
      WHERE oi.order_id=o.id AND oi.product_variant_id=i.product_variant_id
      ORDER BY oi.id
      LIMIT 1
    ) snapshot ON TRUE
    WHERE o.order_type='one_time'
      AND o.payment_method='cod'
      AND o.status IN ('pending_confirmation','confirmed','processing','out_for_delivery')
      AND p.product_type::text='grocery_dairy'
      AND p.is_active IS TRUE
      AND pv.is_orderable IS TRUE
      AND b.active_reserved_units>0
      AND (p_status IS NULL OR o.status::text=p_status)
      AND (p_service_area_id IS NULL OR o.service_area_id=p_service_area_id)
  ), counted_rows AS (
    SELECT r.*,count(*) OVER() AS result_count
    FROM reservation_rows r
  )
  SELECT r.order_id,r.order_number,r.delivery_date,r.delivery_slot_label,r.inventory_id,
    r.product_variant_id,r.product_label,r.service_area_name,r.initial_reserved_units,
    r.released_units,r.fulfilled_units,r.active_reserved_units,r.order_status,
    r.has_duplicate_movements,(r.result_count>p_offset+p_limit)
  FROM counted_rows r
  ORDER BY r.delivery_date ASC NULLS LAST,r.order_number ASC,r.inventory_id ASC
  OFFSET p_offset LIMIT p_limit;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_admin_inventory_reservations(integer,integer,text,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_inventory_reservations(integer,integer,text,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.get_admin_inventory_reservations(integer,integer,text,uuid) IS
  'Returns bounded active physical non-milk reservation balances from the immutable movement ledger; requires Primary Admin authorization and returns no customer PII.';
