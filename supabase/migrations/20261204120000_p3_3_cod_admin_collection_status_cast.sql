-- Restore the exact text type promised by the admin COD collection RPC.
-- cod_collections.status is varchar(30); PL/pgSQL RETURN QUERY requires the
-- selected expression to match the declared RETURNS TABLE type exactly.
-- CREATE OR REPLACE preserves the existing function owner and ACL.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_cod_collection(
  p_order_id uuid
)
RETURNS TABLE(
  collection_id uuid,
  order_id uuid,
  amount_collected_paise integer,
  collection_status text,
  collected_by_staff_id uuid,
  collected_at timestamptz,
  receipt_reference text,
  collection_notes text,
  verified_by_manager_id uuid,
  verified_at timestamptz,
  rejected_by_manager_id uuid,
  rejected_at timestamptz,
  rejection_reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only owner/admin can view COD collection review details'
      USING ERRCODE = '42501';
  END IF;
  IF p_order_id IS NULL THEN
    RAISE EXCEPTION 'Order is required' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT c.id, c.order_id, c.amount_collected_paise, c.status::text,
    c.collected_by_staff_id, c.collected_at, c.receipt_reference,
    c.collection_notes, c.verified_by_manager_id, c.verified_at,
    c.rejected_by_manager_id, c.rejected_at, c.rejection_reason
  FROM public.cod_collections AS c
  JOIN public.orders AS o ON o.id = c.order_id
  WHERE c.order_id = p_order_id
    AND o.order_type = 'one_time'
    AND o.payment_method = 'cod';
END;
$function$;

COMMIT;
