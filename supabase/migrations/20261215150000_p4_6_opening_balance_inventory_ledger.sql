-- P4.6: include documented physical opening balances in the inventory ledger.
-- This changes reconciliation semantics only; it does not write inventory or movements.
BEGIN;

CREATE OR REPLACE FUNCTION private.audit_inventory_stock()
RETURNS TABLE(
  audit_type text,
  inventory_id uuid,
  product_variant_id character varying,
  service_area_id uuid,
  recorded_available_stock integer,
  ledger_available_stock integer,
  recorded_reserved_stock integer,
  ledger_reserved_stock integer,
  free_stock integer,
  safety_stock integer,
  detail text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only owner/admin can audit physical inventory stock'
      USING ERRCODE='42501';
  END IF;

  RETURN QUERY
  WITH movement_ledger AS (
    SELECT
      im.inventory_id,
      COALESCE(
        pg_catalog.sum(im.change_amount) FILTER (
          WHERE im.movement_type IN (
            'opening_balance',
            'stock_receipt',
            'spoilage',
            'damage',
            'stocktake_adjustment',
            'order_fulfilled'
          )
        ),
        0
      )::integer AS ledger_available,
      COALESCE(
        pg_catalog.sum(im.change_amount) FILTER (
          WHERE im.movement_type IN (
            'order_reservation',
            'order_reservation_release',
            'order_fulfilled'
          )
        ),
        0
      )::integer AS ledger_reserved
    FROM public.inventory_movements im
    GROUP BY im.inventory_id
  )
  SELECT
    'on_hand_balance'::text,
    i.id,
    i.product_variant_id,
    i.service_area_id,
    i.available_stock,
    COALESCE(l.ledger_available, 0),
    i.reserved_stock,
    COALESCE(l.ledger_reserved, 0),
    i.available_stock - i.reserved_stock,
    i.safety_stock,
    pg_catalog.format(
      'available_stock (%s) differs from physical movement ledger (%s)',
      i.available_stock,
      COALESCE(l.ledger_available, 0)
    )
  FROM public.inventory i
  LEFT JOIN movement_ledger l ON l.inventory_id = i.id
  WHERE i.available_stock <> COALESCE(l.ledger_available, 0)

  UNION ALL

  SELECT
    'reserved_balance'::text,
    i.id,
    i.product_variant_id,
    i.service_area_id,
    i.available_stock,
    COALESCE(l.ledger_available, 0),
    i.reserved_stock,
    COALESCE(l.ledger_reserved, 0),
    i.available_stock - i.reserved_stock,
    i.safety_stock,
    pg_catalog.format(
      'reserved_stock (%s) differs from reservation ledger (%s)',
      i.reserved_stock,
      COALESCE(l.ledger_reserved, 0)
    )
  FROM public.inventory i
  LEFT JOIN movement_ledger l ON l.inventory_id = i.id
  WHERE i.reserved_stock <> COALESCE(l.ledger_reserved, 0)

  UNION ALL

  SELECT
    'free_stock_negative'::text,
    i.id,
    i.product_variant_id,
    i.service_area_id,
    i.available_stock,
    COALESCE(l.ledger_available, 0),
    i.reserved_stock,
    COALESCE(l.ledger_reserved, 0),
    i.available_stock - i.reserved_stock,
    i.safety_stock,
    pg_catalog.format(
      'reserved_stock (%s) exceeds physical on-hand stock (%s)',
      i.reserved_stock,
      i.available_stock
    )
  FROM public.inventory i
  LEFT JOIN movement_ledger l ON l.inventory_id = i.id
  WHERE i.available_stock < i.reserved_stock;
END;
$function$;

COMMIT;
