-- P7.3: Primary Admin subscription lifecycle, package COD, delivery and wallet-credit summary.
-- Each source uses its own business cohort: subscriptions.created_at, collection.collected_at,
-- subscription_deliveries.delivery_date, and wallet_transactions.created_at.
BEGIN;

CREATE OR REPLACE FUNCTION private.get_admin_reporting_subscription_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  subscription_count bigint,
  active_count bigint,
  paused_count bigint,
  cancelled_count bigint,
  completed_count bigint,
  pending_payment_count bigint,
  legacy_subscription_count bigint,
  prepaid_subscription_count bigint,
  package_cod_collection_count bigint,
  package_cod_collected_paise bigint,
  delivery_count bigint,
  scheduled_delivery_count bigint,
  assigned_delivery_count bigint,
  out_for_delivery_delivery_count bigint,
  delivered_delivery_count bigint,
  skipped_delivery_count bigint,
  failed_delivery_count bigint,
  wallet_refund_credit_count bigint,
  wallet_refund_credit_paise bigint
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
    RAISE EXCEPTION 'Only Primary Admin can view subscription reporting summaries'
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
  WITH subscription_cohort AS (
    SELECT s.status, s.billing_model
    FROM public.subscriptions AS s
    WHERE s.created_at >= v_from
      AND s.created_at < v_to_exclusive
      AND (p_service_area_id IS NULL OR s.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR s.delivery_slot_id = p_delivery_slot_id)
  ),
  package_cash_cohort AS (
    SELECT c.amount_collected_paise
    FROM public.subscription_package_cash_collections AS c
    JOIN public.subscriptions AS s ON s.id = c.subscription_id
    WHERE c.collected_at >= v_from
      AND c.collected_at < v_to_exclusive
      AND s.billing_model = 'prepaid_package_cod'
      AND (p_service_area_id IS NULL OR s.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR s.delivery_slot_id = p_delivery_slot_id)
  ),
  delivery_cohort AS (
    SELECT d.status
    FROM public.subscription_deliveries AS d
    JOIN public.subscriptions AS s ON s.id = d.subscription_id
    WHERE d.delivery_date BETWEEN p_from_date AND p_to_date
      AND (p_service_area_id IS NULL OR s.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR d.delivery_slot_id = p_delivery_slot_id)
  ),
  wallet_refund_cohort AS (
    SELECT w.amount_paise
    FROM public.customer_wallet_transactions AS w
    JOIN public.subscription_refund_requests AS r
      ON r.wallet_transaction_id = w.id
    JOIN public.subscriptions AS s ON s.id = r.subscription_id
    WHERE w.created_at >= v_from
      AND w.created_at < v_to_exclusive
      AND w.direction = 'credit'
      AND w.source_type = 'subscription_refund'
      AND r.status = 'approved'
      AND (p_service_area_id IS NULL OR s.service_area_id = p_service_area_id)
      AND (p_delivery_slot_id IS NULL OR s.delivery_slot_id = p_delivery_slot_id)
  )
  SELECT
    (SELECT count(*)::bigint FROM subscription_cohort),
    (SELECT count(*) FILTER (WHERE status = 'active')::bigint FROM subscription_cohort),
    (SELECT count(*) FILTER (WHERE status = 'paused')::bigint FROM subscription_cohort),
    (SELECT count(*) FILTER (WHERE status = 'cancelled')::bigint FROM subscription_cohort),
    (SELECT count(*) FILTER (WHERE status = 'completed')::bigint FROM subscription_cohort),
    (SELECT count(*) FILTER (WHERE status = 'pending_payment')::bigint FROM subscription_cohort),
    (SELECT count(*) FILTER (WHERE billing_model = 'legacy_per_delivery')::bigint FROM subscription_cohort),
    (SELECT count(*) FILTER (WHERE billing_model = 'prepaid_package_cod')::bigint FROM subscription_cohort),
    (SELECT count(*)::bigint FROM package_cash_cohort),
    COALESCE((SELECT sum(amount_collected_paise::bigint) FROM package_cash_cohort), 0)::bigint,
    (SELECT count(*)::bigint FROM delivery_cohort),
    (SELECT count(*) FILTER (WHERE status = 'scheduled')::bigint FROM delivery_cohort),
    (SELECT count(*) FILTER (WHERE status = 'assigned')::bigint FROM delivery_cohort),
    (SELECT count(*) FILTER (WHERE status = 'out_for_delivery')::bigint FROM delivery_cohort),
    (SELECT count(*) FILTER (WHERE status = 'delivered')::bigint FROM delivery_cohort),
    (SELECT count(*) FILTER (WHERE status = 'skipped')::bigint FROM delivery_cohort),
    (SELECT count(*) FILTER (WHERE status = 'failed')::bigint FROM delivery_cohort),
    (SELECT count(*)::bigint FROM wallet_refund_cohort),
    COALESCE((SELECT sum(amount_paise) FROM wallet_refund_cohort), 0)::bigint;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_reporting_subscription_summary(date,date,uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.get_admin_reporting_subscription_summary(
  p_from_date date,
  p_to_date date,
  p_service_area_id uuid DEFAULT NULL,
  p_delivery_slot_id uuid DEFAULT NULL
)
RETURNS TABLE(
  subscription_count bigint,
  active_count bigint,
  paused_count bigint,
  cancelled_count bigint,
  completed_count bigint,
  pending_payment_count bigint,
  legacy_subscription_count bigint,
  prepaid_subscription_count bigint,
  package_cod_collection_count bigint,
  package_cod_collected_paise bigint,
  delivery_count bigint,
  scheduled_delivery_count bigint,
  assigned_delivery_count bigint,
  out_for_delivery_delivery_count bigint,
  delivered_delivery_count bigint,
  skipped_delivery_count bigint,
  failed_delivery_count bigint,
  wallet_refund_credit_count bigint,
  wallet_refund_credit_paise bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $wrapper$
  SELECT
    subscription_count,
    active_count,
    paused_count,
    cancelled_count,
    completed_count,
    pending_payment_count,
    legacy_subscription_count,
    prepaid_subscription_count,
    package_cod_collection_count,
    package_cod_collected_paise,
    delivery_count,
    scheduled_delivery_count,
    assigned_delivery_count,
    out_for_delivery_delivery_count,
    delivered_delivery_count,
    skipped_delivery_count,
    failed_delivery_count,
    wallet_refund_credit_count,
    wallet_refund_credit_paise
  FROM private.get_admin_reporting_subscription_summary(
    p_from_date,p_to_date,p_service_area_id,p_delivery_slot_id
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_reporting_subscription_summary(date,date,uuid,uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_reporting_subscription_summary(date,date,uuid,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.get_admin_reporting_subscription_summary(date,date,uuid,uuid) IS
'P7.3 Primary Admin-only subscription summary. Subscription lifecycle uses created_at cohort; package COD uses actual package collection time and counts one unique collection per prepaid subscription; delivery outcomes use delivery_date; wallet refund amounts include only approved non-withdrawable wallet credit ledger entries. All money is integer paise and not cash payout unless explicitly package COD collected.';

COMMIT;
