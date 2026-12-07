-- P7.3: Primary Admin-only inventory and refunds/wallet reporting.
-- Read-only bounded aggregates; operational ledgers remain the source of truth.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_reporting_inventory_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL
)
RETURNS TABLE(
  section text,
  movement_type text,
  record_count bigint,
  quantity_delta bigint,
  inventory_sku_count bigint,
  on_hand_units bigint,
  available_units bigint,
  reserved_units bigint,
  safety_stock_units bigint,
  below_safety_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only Primary Admin can view inventory reporting summaries' USING ERRCODE='42501';
  END IF;
  IF p_from_date IS NULL OR p_to_date IS NULL OR p_from_date > p_to_date
     OR p_to_date - p_from_date > 366 THEN
    RAISE EXCEPTION 'A valid inventory reporting date range of at most 367 calendar days is required' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  WITH stock AS (
    SELECT count(*)::bigint AS sku_count,
      COALESCE(sum(i.available_stock::bigint),0)::bigint AS on_hand_units,
      COALESCE(sum(greatest(i.available_stock - i.reserved_stock,0)::bigint),0)::bigint AS available_units,
      COALESCE(sum(i.reserved_stock::bigint),0)::bigint AS reserved_units,
      COALESCE(sum(i.safety_stock::bigint),0)::bigint AS safety_stock_units,
      count(*) FILTER (WHERE i.available_stock < i.safety_stock)::bigint AS below_safety_count
    FROM public.inventory i
    WHERE (p_service_area_id IS NULL OR i.service_area_id = p_service_area_id)
  ), movements AS (
    SELECT im.movement_type::text AS movement_type,
      count(*)::bigint AS record_count,
      COALESCE(sum(im.change_amount::bigint),0)::bigint AS quantity_delta
    FROM public.inventory_movements im
    JOIN public.inventory i ON i.id = im.inventory_id
    WHERE im.created_at >= (p_from_date::timestamp AT TIME ZONE 'Asia/Kolkata')
      AND im.created_at < ((p_to_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
      AND (p_service_area_id IS NULL OR i.service_area_id = p_service_area_id)
    GROUP BY im.movement_type
  )
  SELECT 'stock_snapshot'::text, NULL::text, 0::bigint, 0::bigint,
    s.sku_count,s.on_hand_units,s.available_units,s.reserved_units,s.safety_stock_units,s.below_safety_count
  FROM stock s
  UNION ALL
  SELECT 'movement'::text,m.movement_type,m.record_count,m.quantity_delta,
    s.sku_count,s.on_hand_units,s.available_units,s.reserved_units,s.safety_stock_units,s.below_safety_count
  FROM movements m CROSS JOIN stock s
  ORDER BY 1,2;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_reporting_inventory_summary(date,date,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_admin_reporting_inventory_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL
)
RETURNS TABLE(
  section text,movement_type text,record_count bigint,quantity_delta bigint,
  inventory_sku_count bigint,on_hand_units bigint,available_units bigint,reserved_units bigint,
  safety_stock_units bigint,below_safety_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $wrapper$
  SELECT * FROM private.get_admin_reporting_inventory_summary(p_from_date,p_to_date,p_service_area_id);
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_reporting_inventory_summary(date,date,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_reporting_inventory_summary(date,date,uuid) TO authenticated;

COMMENT ON FUNCTION public.get_admin_reporting_inventory_summary(date,date,uuid) IS
'Primary Admin-only physical inventory snapshot and movement summary. Current stock is a point-in-time snapshot; movement rows use the selected Asia/Kolkata created_at cohort. Existing inventory rows remain authoritative for physical SKU eligibility; centrally supplied milk is not added to inventory by this report.';

CREATE OR REPLACE FUNCTION private.get_admin_reporting_refunds_wallet_summary(
  p_from_date date,
  p_to_date date
)
RETURNS TABLE(
  refund_request_count bigint,
  pending_request_count bigint,
  approved_request_count bigint,
  rejected_request_count bigint,
  requested_amount_paise bigint,
  approved_request_amount_paise bigint,
  rejected_request_amount_paise bigint,
  wallet_credit_count bigint,
  wallet_credit_paise bigint,
  wallet_debit_count bigint,
  wallet_debit_paise bigint,
  current_wallet_liability_paise bigint,
  lifetime_wallet_ledger_net_paise bigint,
  wallet_reconciliation_delta_paise bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only Primary Admin can view refund and wallet reporting summaries' USING ERRCODE='42501';
  END IF;
  IF p_from_date IS NULL OR p_to_date IS NULL OR p_from_date > p_to_date
     OR p_to_date - p_from_date > 366 THEN
    RAISE EXCEPTION 'A valid refunds reporting date range of at most 367 calendar days is required' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  WITH requests AS (
    SELECT count(*)::bigint AS request_count,
      count(*) FILTER (WHERE r.status='pending')::bigint AS pending_count,
      count(*) FILTER (WHERE r.status='approved')::bigint AS approved_count,
      count(*) FILTER (WHERE r.status='rejected')::bigint AS rejected_count,
      COALESCE(sum(r.requested_amount_paise::bigint),0)::bigint AS requested_amount,
      COALESCE(sum(r.requested_amount_paise::bigint) FILTER (WHERE r.status='approved'),0)::bigint AS approved_amount,
      COALESCE(sum(r.requested_amount_paise::bigint) FILTER (WHERE r.status='rejected'),0)::bigint AS rejected_amount
    FROM public.subscription_refund_requests r
    WHERE r.created_at >= (p_from_date::timestamp AT TIME ZONE 'Asia/Kolkata')
      AND r.created_at < ((p_to_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
  ), period_wallet AS (
    SELECT count(*) FILTER (WHERE t.direction='credit')::bigint AS credit_count,
      COALESCE(sum(t.amount_paise) FILTER (WHERE t.direction='credit'),0)::bigint AS credit_amount,
      count(*) FILTER (WHERE t.direction='debit')::bigint AS debit_count,
      COALESCE(sum(t.amount_paise) FILTER (WHERE t.direction='debit'),0)::bigint AS debit_amount
    FROM public.customer_wallet_transactions t
    WHERE t.created_at >= (p_from_date::timestamp AT TIME ZONE 'Asia/Kolkata')
      AND t.created_at < ((p_to_date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
  ), wallet_total AS (
    SELECT COALESCE(sum(w.balance_paise),0)::bigint AS liability
    FROM public.customer_wallet_accounts w
  ), ledger_total AS (
    SELECT COALESCE(sum(CASE WHEN t.direction='credit' THEN t.amount_paise
                             WHEN t.direction='debit' THEN -t.amount_paise ELSE 0 END),0)::bigint AS ledger_net
    FROM public.customer_wallet_transactions t
  )
  SELECT r.request_count,r.pending_count,r.approved_count,r.rejected_count,
    r.requested_amount,r.approved_amount,r.rejected_amount,
    p.credit_count,p.credit_amount,p.debit_count,p.debit_amount,
    w.liability,l.ledger_net,(w.liability-l.ledger_net)::bigint
  FROM requests r CROSS JOIN period_wallet p CROSS JOIN wallet_total w CROSS JOIN ledger_total l;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_reporting_refunds_wallet_summary(date,date)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_admin_reporting_refunds_wallet_summary(
  p_from_date date,
  p_to_date date
)
RETURNS TABLE(
  refund_request_count bigint,pending_request_count bigint,approved_request_count bigint,
  rejected_request_count bigint,requested_amount_paise bigint,approved_request_amount_paise bigint,
  rejected_request_amount_paise bigint,wallet_credit_count bigint,wallet_credit_paise bigint,
  wallet_debit_count bigint,wallet_debit_paise bigint,current_wallet_liability_paise bigint,
  lifetime_wallet_ledger_net_paise bigint,wallet_reconciliation_delta_paise bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=''
AS $wrapper$
  SELECT * FROM private.get_admin_reporting_refunds_wallet_summary(p_from_date,p_to_date);
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_reporting_refunds_wallet_summary(date,date)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_reporting_refunds_wallet_summary(date,date) TO authenticated;

COMMENT ON FUNCTION public.get_admin_reporting_refunds_wallet_summary(date,date) IS
'Primary Admin-only refund request and non-withdrawable wallet report. Request and transaction activity use Asia/Kolkata created_at cohorts; current wallet liability and lifetime ledger reconciliation are point-in-time balances. Wallet credits are not cash payouts.';

COMMIT;
