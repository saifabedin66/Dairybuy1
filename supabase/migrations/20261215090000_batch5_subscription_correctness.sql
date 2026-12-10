-- Batch 5: subscription lifecycle correctness.
--  * Paused deliveries (status skipped by pause, no skip record) no longer
--    cancel their day allocation: resume extends the plan, so those days are
--    still delivered later and must not become refundable.
--  * Failed deliveries now cancel their allocation (refundable) like skips.
--  * Cancelling a prepaid subscription also cancels past scheduled
--    allocations that were never delivered (missed/failed/paused days),
--    unless a delivery for that date is in flight or delivered.
--  * A terminal delivery (delivered/failed/customer-skipped) completes the
--    subscription once delivered + skipped + failed days reach the plan
--    duration, so failed days cannot strand an active subscription.
--  * Package cash collection no longer marks cancelled/failed subscription
--    orders as captured.
--  * The scheduler catches up overdue subscriptions: it generates for the
--    requested date when next_delivery_date is today or earlier, instead of
--    stalling forever on a missed day. Missed past days stay undelivered
--    and their allocations become refundable on cancellation (above).
BEGIN;

-- 1. Allocation sync: paused skips are not cancellations; failures are.
CREATE OR REPLACE FUNCTION private.p6_4_sync_day_allocation_status()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_status text;
BEGIN
  IF NEW.status=OLD.status THEN RETURN NEW; END IF;
  IF NEW.status='skipped' AND NEW.delivery_notes='Subscription paused before dispatch' THEN RETURN NEW; END IF;
  IF NEW.status NOT IN ('delivered','skipped','failed') THEN RETURN NEW; END IF;
  SELECT s.billing_model INTO v_status FROM public.subscriptions s WHERE s.id=NEW.subscription_id;
  IF v_status='prepaid_package_cod' THEN
    UPDATE public.subscription_day_allocations
    SET status=CASE WHEN NEW.status='delivered' THEN 'delivered' ELSE 'cancelled' END,updated_at=now()
    WHERE subscription_id=NEW.subscription_id AND delivery_date=NEW.delivery_date
      AND status IN ('scheduled','cancelled');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.p6_4_sync_day_allocation_status() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_sync_day_allocation_status ON public.subscription_deliveries;
CREATE TRIGGER p6_4_sync_day_allocation_status
AFTER UPDATE OF status ON public.subscription_deliveries
FOR EACH ROW EXECUTE FUNCTION private.p6_4_sync_day_allocation_status();

-- 2. Cancellation sweep also covers past undelivered scheduled allocations.
CREATE OR REPLACE FUNCTION private.p6_4_cancel_remaining_allocations()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_local_time time := (now() AT TIME ZONE 'Asia/Kolkata')::time;
  v_cutoff time;
BEGIN
  IF NEW.status='cancelled' AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.billing_model='prepaid_package_cod' THEN
    SELECT ds.cancellation_deadline_time INTO v_cutoff
    FROM public.delivery_slots ds WHERE ds.id=NEW.delivery_slot_id;
    UPDATE public.subscription_day_allocations a
    SET status='cancelled',updated_at=now()
    WHERE a.subscription_id=NEW.id AND a.status='scheduled'
      AND (
        a.delivery_date>v_today
        OR (a.delivery_date=v_today AND v_cutoff IS NOT NULL AND v_local_time<v_cutoff)
        OR a.delivery_date<v_today
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.subscription_deliveries d
        WHERE d.subscription_id=NEW.id AND d.delivery_date=a.delivery_date
          AND d.status IN ('assigned','out_for_delivery','delivered')
      );
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.p6_4_cancel_remaining_allocations() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_cancel_remaining_allocations ON public.subscriptions;
CREATE TRIGGER p6_4_cancel_remaining_allocations
AFTER UPDATE OF status ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION private.p6_4_cancel_remaining_allocations();

-- 3. Completion: delivered + customer-skipped + failed days consume the plan.
CREATE OR REPLACE FUNCTION private.complete_subscription_when_days_consumed()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_days integer;
  v_consumed integer;
BEGIN
  IF NEW.status NOT IN ('delivered','failed')
     AND NOT (
       NEW.status='skipped'
       AND EXISTS (
         SELECT 1 FROM public.subscription_skip_records sr
         WHERE sr.subscription_id=NEW.subscription_id AND sr.skip_date=NEW.delivery_date
       )
     ) THEN
    RETURN NEW;
  END IF;
  SELECT s.* INTO v_sub FROM public.subscriptions AS s
  WHERE s.id=NEW.subscription_id FOR UPDATE;
  IF NOT FOUND OR v_sub.status<>'active' THEN
    RETURN NEW;
  END IF;
  v_days := COALESCE(v_sub.duration_days, CASE v_sub.plan_type WHEN '7_day' THEN 7 ELSE 30 END);
  SELECT
    (SELECT count(*)::integer FROM public.subscription_deliveries d
      WHERE d.subscription_id=v_sub.id AND d.status='delivered')
    + (SELECT count(*)::integer FROM public.subscription_skip_records sr
      WHERE sr.subscription_id=v_sub.id)
    + (SELECT count(*)::integer FROM public.subscription_deliveries d
      WHERE d.subscription_id=v_sub.id AND d.status='failed')
  INTO v_consumed;
  IF v_consumed>=v_days THEN
    UPDATE public.subscriptions
    SET status='completed',next_delivery_date=NULL,updated_at=pg_catalog.now()
    WHERE id=v_sub.id;
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.complete_subscription_when_days_consumed()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS trg_subscription_completion_on_terminal_delivery ON public.subscription_deliveries;
CREATE TRIGGER trg_subscription_completion_on_terminal_delivery
AFTER INSERT OR UPDATE OF status ON public.subscription_deliveries
FOR EACH ROW EXECUTE FUNCTION private.complete_subscription_when_days_consumed();

-- 4. Package collection must not capture cancelled/failed subscription orders.
DO $migration$
DECLARE
  v_definition text;
  v_old text := $old$AND o.payment_status='pending'::public.payment_status_enum;$old$;
  v_new text := $new$AND o.payment_status='pending'::public.payment_status_enum AND o.status NOT IN ('cancelled','failed');$new$;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)'::pg_catalog.regprocedure
  ) INTO v_definition;
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Package collection order-capture anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

-- 5. Scheduler catch-up: generate for today when next_delivery_date is
--    today or earlier (the same-day payment guard above deliberately keeps
--    its exact-date predicate so an overdue unpaid subscription cannot
--    block generation for every other subscription).
DO $migration$
DECLARE
  v_definition text;
  v_old text;
  v_new text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::pg_catalog.regprocedure
  ) INTO v_definition;

  v_old := 'AND s.next_delivery_date=p_delivery_date' || chr(10)
        || '      AND s.start_date<=p_delivery_date AND s.end_date>=p_delivery_date' || chr(10)
        || '    ORDER BY s.id';
  v_new := 'AND s.next_delivery_date<=p_delivery_date' || chr(10)
        || '      AND s.start_date<=p_delivery_date AND s.end_date>=p_delivery_date' || chr(10)
        || '    ORDER BY s.id';
  IF pg_catalog.strpos(v_definition, v_old) = 0 THEN
    RAISE EXCEPTION 'Subscription scheduler catch-up anchor not found';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_old, v_new);
  EXECUTE v_definition;
END;
$migration$;

COMMIT;
