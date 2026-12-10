-- P8.2-E: dedicated cash handover and reconciliation for subscription vendor-change surcharges.
-- Existing one-time COD handover tables and RPC contracts are not changed.
BEGIN;

CREATE OR REPLACE FUNCTION private.submit_subscription_vendor_change_cash_handover(
  p_collection_ids uuid[],
  p_received_amount_paise bigint,
  p_idempotency_key uuid
)
RETURNS TABLE(
  handover_id uuid,
  handover_number text,
  expected_amount_paise bigint,
  received_amount_paise bigint,
  handover_status text,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_existing public.subscription_vendor_change_cash_handovers%ROWTYPE;
  v_fingerprint text;
  v_collection_count integer;
  v_expected bigint;
  v_business_date date;
  v_delivery_slot_id uuid;
  v_service_area_id uuid;
  v_handover_id uuid;
  v_handover_number text;
BEGIN
  IF v_actor IS NULL OR NOT private.is_staff() THEN
    RAISE EXCEPTION 'Delivery staff authorization required' USING ERRCODE='42501';
  END IF;
  IF p_collection_ids IS NULL OR pg_catalog.cardinality(p_collection_ids)<1
     OR pg_catalog.cardinality(p_collection_ids)>100
     OR p_received_amount_paise IS NULL OR p_received_amount_paise<0
     OR p_idempotency_key IS NULL
     OR pg_catalog.cardinality(p_collection_ids)<>(SELECT pg_catalog.count(DISTINCT x)::integer FROM pg_catalog.unnest(p_collection_ids) AS u(x)) THEN
    RAISE EXCEPTION 'Provide 1 to 100 unique surcharge collections, a non-negative received amount and an idempotency key' USING ERRCODE='22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('subscription-vendor-handover:'||v_actor::text||':'||p_idempotency_key::text,0)
  );

  v_fingerprint:=pg_catalog.md5(pg_catalog.concat_ws('|',v_actor::text,
    (SELECT pg_catalog.string_agg(x::text,',' ORDER BY x::text)
     FROM pg_catalog.unnest(p_collection_ids) AS u(x)),
    p_received_amount_paise::text));

  SELECT h.* INTO v_existing
  FROM public.subscription_vendor_change_cash_handovers h
  WHERE h.idempotency_key=p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.request_fingerprint<>v_fingerprint OR v_existing.staff_id<>v_actor THEN
      RAISE EXCEPTION 'Cash handover idempotency key was reused with a different request' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_existing.handover_number,v_existing.expected_amount_paise,
      v_existing.received_amount_paise,v_existing.status,true;
    RETURN;
  END IF;

  PERFORM 1
  FROM public.subscription_vendor_change_collections c
  WHERE c.id=ANY(p_collection_ids)
  ORDER BY c.id
  FOR UPDATE;

  SELECT pg_catalog.count(*)::integer,
         COALESCE(pg_catalog.sum(c.amount_collected_paise),0)::bigint,
         pg_catalog.min(c.delivery_date),
         (pg_catalog.array_agg(s.delivery_slot_id ORDER BY s.delivery_slot_id))[1],
         (pg_catalog.array_agg(s.service_area_id ORDER BY s.service_area_id))[1]
  INTO v_collection_count,v_expected,v_business_date,v_delivery_slot_id,v_service_area_id
  FROM public.subscription_vendor_change_collections c
  JOIN public.subscription_deliveries d ON d.id=c.delivery_id
  JOIN public.subscriptions s ON s.id=c.subscription_id
  WHERE c.id=ANY(p_collection_ids)
    AND c.status='collected'
    AND c.collected_by_staff_id=v_actor
    AND c.assigned_staff_id=v_actor
    AND d.assigned_staff_id=v_actor
    AND d.status='delivered';

  IF v_collection_count<>pg_catalog.cardinality(p_collection_ids) OR v_expected<=0 THEN
    RAISE EXCEPTION 'Every surcharge collection must be collected by this staff member on a delivered assigned route' USING ERRCODE='23514';
  END IF;

  IF (
    SELECT pg_catalog.count(*) FROM (
      SELECT DISTINCT c.delivery_date,s.delivery_slot_id,s.service_area_id
      FROM public.subscription_vendor_change_collections c
      JOIN public.subscriptions s ON s.id=c.subscription_id
      WHERE c.id=ANY(p_collection_ids)
    ) AS batch_dimensions
  )<>1 THEN
    RAISE EXCEPTION 'A surcharge handover batch must use one delivery date, slot and service area' USING ERRCODE='23514';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscription_vendor_change_cash_handover_items hi
    WHERE hi.collection_id=ANY(p_collection_ids)
  ) THEN
    RAISE EXCEPTION 'A surcharge collection has already been included in a cash handover' USING ERRCODE='23505';
  END IF;

  v_handover_number:='SVC-HO-'||
    pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD')||'-'||
    pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-',''),1,8));

  INSERT INTO public.subscription_vendor_change_cash_handovers(
    handover_number,idempotency_key,request_fingerprint,staff_id,business_date,
    delivery_slot_id,service_area_id,expected_amount_paise,received_amount_paise,
    status,submitted_by
  ) VALUES(
    v_handover_number,p_idempotency_key,v_fingerprint,v_actor,v_business_date,
    v_delivery_slot_id,v_service_area_id,v_expected,p_received_amount_paise,
    'submitted',v_actor
  ) RETURNING id INTO v_handover_id;

  INSERT INTO public.subscription_vendor_change_cash_handover_items(handover_id,collection_id,amount_paise)
  SELECT v_handover_id,c.id,c.amount_collected_paise
  FROM public.subscription_vendor_change_collections c
  WHERE c.id=ANY(p_collection_ids)
  ORDER BY c.id;

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.cash_handover_submitted',
    'subscription_vendor_change_cash_handovers',v_handover_id::text,NULL,
    pg_catalog.jsonb_build_object('collection_ids',p_collection_ids,
      'expected_amount_paise',v_expected,'received_amount_paise',p_received_amount_paise,
      'business_date',v_business_date,'delivery_slot_id',v_delivery_slot_id,
      'service_area_id',v_service_area_id));

  RETURN QUERY SELECT v_handover_id,v_handover_number,v_expected,p_received_amount_paise,'submitted'::text,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.submit_subscription_vendor_change_cash_handover(
  p_collection_ids uuid[],
  p_received_amount_paise bigint,
  p_idempotency_key uuid
)
RETURNS TABLE(
  handover_id uuid,
  handover_number text,
  expected_amount_paise bigint,
  received_amount_paise bigint,
  handover_status text,
  was_replayed boolean
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.submit_subscription_vendor_change_cash_handover(
    p_collection_ids,p_received_amount_paise,p_idempotency_key
  );
$function$;

REVOKE ALL ON FUNCTION public.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.submit_subscription_vendor_change_cash_handover(uuid[],bigint,uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.review_subscription_vendor_change_cash_handover(
  p_handover_id uuid,
  p_action text,
  p_reason text DEFAULT NULL
)
RETURNS TABLE(handover_id uuid,handover_status text,was_replayed boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_handover public.subscription_vendor_change_cash_handovers%ROWTYPE;
  v_action text:=pg_catalog.lower(pg_catalog.btrim(p_action));
  v_reason text:=NULLIF(pg_catalog.btrim(p_reason),'');
  v_status text;
BEGIN
  IF v_actor IS NULL OR NOT private.is_primary_admin() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;
  IF p_handover_id IS NULL OR v_action NOT IN ('accept','dispute')
     OR (v_action='dispute' AND (v_reason IS NULL OR pg_catalog.length(v_reason)<5 OR pg_catalog.length(v_reason)>500))
     OR (p_reason IS NOT NULL AND pg_catalog.length(p_reason)>500) THEN
    RAISE EXCEPTION 'Valid handover action and dispute reason are required' USING ERRCODE='22023';
  END IF;

  SELECT h.* INTO v_handover
  FROM public.subscription_vendor_change_cash_handovers h
  WHERE h.id=p_handover_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Subscription vendor-change cash handover not found' USING ERRCODE='P0002'; END IF;

  IF v_handover.status IN ('accepted','disputed') THEN
    IF v_handover.reviewed_by_admin_id=v_actor
       AND v_handover.review_note IS NOT DISTINCT FROM v_reason
       AND v_handover.status=(CASE WHEN v_action='accept' THEN 'accepted' ELSE 'disputed' END) THEN
      RETURN QUERY SELECT v_handover.id,v_handover.status,true;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Cash handover has already been reviewed' USING ERRCODE='23505';
  END IF;
  IF v_handover.status<>'submitted' THEN
    RAISE EXCEPTION 'Only submitted cash handovers can be reviewed' USING ERRCODE='23514';
  END IF;
  IF v_action='accept' AND v_handover.received_amount_paise<>v_handover.expected_amount_paise THEN
    RAISE EXCEPTION 'Cash handover cannot be accepted while received and expected amounts differ' USING ERRCODE='23514';
  END IF;

  v_status:=CASE WHEN v_action='accept' THEN 'accepted' ELSE 'disputed' END;
  UPDATE public.subscription_vendor_change_cash_handovers
  SET status=v_status,reviewed_by_admin_id=v_actor,reviewed_at=pg_catalog.now(),
      review_note=v_reason
  WHERE id=v_handover.id;

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.cash_handover_reviewed',
    'subscription_vendor_change_cash_handovers',v_handover.id::text,
    pg_catalog.jsonb_build_object('status','submitted'),
    pg_catalog.jsonb_build_object('status',v_status,'reason',v_reason,
      'expected_amount_paise',v_handover.expected_amount_paise,
      'received_amount_paise',v_handover.received_amount_paise));

  RETURN QUERY SELECT v_handover.id,v_status,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.review_subscription_vendor_change_cash_handover(uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.review_subscription_vendor_change_cash_handover(
  p_handover_id uuid,
  p_action text,
  p_reason text DEFAULT NULL
)
RETURNS TABLE(handover_id uuid,handover_status text,was_replayed boolean)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.review_subscription_vendor_change_cash_handover(p_handover_id,p_action,p_reason);
$function$;

REVOKE ALL ON FUNCTION public.review_subscription_vendor_change_cash_handover(uuid,text,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.review_subscription_vendor_change_cash_handover(uuid,text,text)
  TO authenticated;

COMMIT;
