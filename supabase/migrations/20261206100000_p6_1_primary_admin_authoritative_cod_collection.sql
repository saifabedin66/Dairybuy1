-- P6.1: make one-time COD cash collection Primary Admin-only and
-- derive the recorded amount from the locked authoritative order row.
--
-- Keep the legacy RPC signature for compatibility, but reject any client amount
-- that differs from the order total. The new Admin action does not submit an
-- amount at all. The existing private recorder remains the canonical ledger
-- writer; it is reachable only through this guarded SECURITY DEFINER boundary.

BEGIN;

CREATE OR REPLACE FUNCTION private.record_primary_admin_cod_collection(
  p_order_id uuid,
  p_receipt_reference text DEFAULT NULL,
  p_collection_notes text DEFAULT NULL
)
RETURNS TABLE(
  collection_id uuid,
  order_id uuid,
  amount_collected_paise integer,
  collection_status text,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_order public.orders%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required to record COD cash'
      USING ERRCODE = '42501';
  END IF;

  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order is required' USING ERRCODE = '22023';
  END IF;

  SELECT o.* INTO v_order
  FROM public.orders AS o
  WHERE o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_order.order_type <> 'one_time'
     OR v_order.payment_method <> 'cod'
     OR v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'Only delivered one-time COD orders can record cash'
      USING ERRCODE = '23514';
  END IF;

  -- The persisted order total is the only accepted collection amount.
  RETURN QUERY
  SELECT *
  FROM private.record_cod_cash_collection(
    p_order_id,
    v_order.total_paise,
    p_receipt_reference,
    p_collection_notes
  );
END;
$function$;

REVOKE ALL ON FUNCTION private.record_primary_admin_cod_collection(uuid,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_primary_admin_cod_collection(
  p_order_id uuid,
  p_receipt_reference text DEFAULT NULL,
  p_collection_notes text DEFAULT NULL
)
RETURNS TABLE(
  collection_id uuid,
  order_id uuid,
  amount_collected_paise integer,
  collection_status text,
  was_replayed boolean
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT * FROM private.record_primary_admin_cod_collection(
    p_order_id, p_receipt_reference, p_collection_notes
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.record_primary_admin_cod_collection(uuid,text,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.record_primary_admin_cod_collection(uuid,text,text)
  TO authenticated;

-- Retain the old endpoint shape for compatibility, but do not allow its
-- caller-supplied amount to become authoritative or to reach the legacy
-- staff-collector branch. It must equal the locked order total.
CREATE OR REPLACE FUNCTION public.record_cod_cash_collection(
  p_order_id uuid,
  p_amount_collected_paise integer,
  p_receipt_reference text DEFAULT NULL,
  p_collection_notes text DEFAULT NULL
)
RETURNS TABLE(
  collection_id uuid,
  order_id uuid,
  amount_collected_paise integer,
  collection_status text,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
DECLARE
  v_order_total integer;
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required to record COD cash'
      USING ERRCODE = '42501';
  END IF;

  SELECT o.total_paise INTO v_order_total
  FROM public.orders AS o
  WHERE o.id = p_order_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_amount_collected_paise IS DISTINCT FROM v_order_total THEN
    RAISE EXCEPTION 'Collected amount must match the authoritative order total'
      USING ERRCODE = '23514';
  END IF;

  RETURN QUERY
  SELECT *
  FROM private.record_primary_admin_cod_collection(
    p_order_id, p_receipt_reference, p_collection_notes
  );
END;
$wrapper$;

REVOKE ALL ON FUNCTION public.record_cod_cash_collection(uuid,integer,text,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.record_cod_cash_collection(uuid,integer,text,text)
  TO authenticated;

COMMENT ON FUNCTION public.record_primary_admin_cod_collection(uuid,text,text) IS
'Records the authoritative full order total for a delivered one-time COD order. Primary Admin only; caller cannot choose the collected amount.';

COMMIT;
