CREATE OR REPLACE FUNCTION private.cancel_subscription(p_subscription_id uuid,p_reason text DEFAULT NULL)
RETURNS TABLE(subscription_id uuid,subscription_status public.subscription_status_enum,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $function$
DECLARE
  v_actor uuid:=auth.uid(); v_sub public.subscriptions%ROWTYPE; v_today date;
  v_slot public.delivery_slots%ROWTYPE; v_local_time time; v_delivery record;
  v_reason text:=NULLIF(pg_catalog.btrim(p_reason),'');
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_reason IS NOT NULL AND pg_catalog.length(p_reason)>300 THEN
    RAISE EXCEPTION 'Cancellation reason is too long' USING ERRCODE='22023';
  END IF;
  SELECT s.* INTO v_sub FROM public.subscriptions s
  WHERE s.id=p_subscription_id AND (s.customer_id=v_actor OR private.is_admin_or_owner()) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Subscription not found' USING ERRCODE='P0002'; END IF;
  IF v_sub.status='cancelled' THEN RETURN QUERY SELECT v_sub.id,v_sub.status,true; RETURN; END IF;
  IF v_sub.status NOT IN ('active','paused') THEN
    RAISE EXCEPTION 'Only active or paused subscriptions can be cancelled' USING ERRCODE='23514';
  END IF;
  v_today:=(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_local_time:=(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::time;
  SELECT ds.* INTO v_slot FROM public.delivery_slots ds WHERE ds.id=v_sub.delivery_slot_id;
  -- Cancellation remains allowed through the stated deadline; it is blocked only after it.
  IF v_sub.next_delivery_date<=v_today AND v_local_time>v_slot.cancellation_deadline_time THEN
    RAISE EXCEPTION 'The current delivery cutoff has passed; cancellation applies to future deliveries only' USING ERRCODE='23514';
  END IF;
  IF EXISTS (SELECT 1 FROM public.subscription_deliveries d
    WHERE d.subscription_id=v_sub.id AND d.delivery_date>=v_today
      AND d.status IN ('assigned','out_for_delivery')) THEN
    RAISE EXCEPTION 'An assigned or dispatched delivery must be resolved before subscription cancellation' USING ERRCODE='23514';
  END IF;
  FOR v_delivery IN
    SELECT d.id,d.order_id FROM public.subscription_deliveries d
    WHERE d.subscription_id=v_sub.id AND d.delivery_date>=v_today
      AND d.status='scheduled' AND d.assigned_staff_id IS NULL
    ORDER BY d.delivery_date,d.id FOR UPDATE
  LOOP
    IF v_delivery.order_id IS NOT NULL THEN
      PERFORM private.release_subscription_order_reservation(
        v_delivery.order_id,v_actor,'Subscription cancelled before dispatch'
      );
    END IF;
    UPDATE public.subscription_deliveries SET status='skipped',delivery_notes='Subscription cancelled'
    WHERE id=v_delivery.id;
  END LOOP;
  UPDATE public.subscriptions SET status='cancelled',cancelled_at=pg_catalog.now(),
    paused_at=NULL,next_delivery_date=NULL,updated_at=pg_catalog.now() WHERE id=v_sub.id;
  INSERT INTO public.subscription_lifecycle_events(subscription_id,actor_id,event_type,effective_date,metadata)
  VALUES(v_sub.id,v_actor,'cancelled',v_today,pg_catalog.jsonb_build_object('reason',v_reason,'refund_created',false));
  RETURN QUERY SELECT v_sub.id,'cancelled'::public.subscription_status_enum,false;
END;
$function$;
