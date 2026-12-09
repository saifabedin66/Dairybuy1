-- P8.2-D: staff-only surcharge collection on the linked delivered subscription route.
BEGIN;

ALTER TABLE public.subscription_vendor_change_collections
  ADD COLUMN IF NOT EXISTS collection_fingerprint text
    CHECK (collection_fingerprint IS NULL OR collection_fingerprint ~ '^[0-9a-f]{32}$');

CREATE OR REPLACE FUNCTION private.record_subscription_vendor_change_collection(
  p_collection_id uuid,
  p_delivery_id uuid,
  p_amount_collected_paise bigint,
  p_idempotency_key uuid,
  p_receipt_reference text DEFAULT NULL,
  p_collection_notes text DEFAULT NULL
)
RETURNS TABLE(
  collection_id uuid,
  settlement_id uuid,
  collection_status text,
  vendor_change_id uuid,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_collection public.subscription_vendor_change_collections%ROWTYPE;
  v_settlement public.subscription_vendor_change_settlements%ROWTYPE;
  v_delivery public.subscription_deliveries%ROWTYPE;
  v_fingerprint text;
  v_change_id uuid;
  v_status text;
BEGIN
  IF v_actor IS NULL OR NOT private.is_staff() THEN
    RAISE EXCEPTION 'Delivery staff authorization required' USING ERRCODE='42501';
  END IF;
  IF p_collection_id IS NULL OR p_delivery_id IS NULL OR p_amount_collected_paise IS NULL
     OR p_amount_collected_paise<0 OR p_idempotency_key IS NULL
     OR (p_receipt_reference IS NOT NULL AND pg_catalog.length(p_receipt_reference)>120)
     OR (p_collection_notes IS NOT NULL AND pg_catalog.length(p_collection_notes)>500) THEN
    RAISE EXCEPTION 'Valid collection, delivery, amount, idempotency key and receipt details are required' USING ERRCODE='22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('subscription-vendor-collection:'||p_collection_id::text||':'||p_idempotency_key::text,0)
  );
  v_fingerprint:=pg_catalog.md5(pg_catalog.concat_ws('|',v_actor::text,p_collection_id::text,
    p_delivery_id::text,p_amount_collected_paise::text,
    COALESCE(p_receipt_reference,''),COALESCE(p_collection_notes,'')));

  SELECT c.* INTO v_collection
  FROM public.subscription_vendor_change_collections c
  WHERE c.id=p_collection_id
  FOR UPDATE;
  IF NOT FOUND OR v_collection.idempotency_key<>p_idempotency_key THEN
    RAISE EXCEPTION 'Surcharge collection obligation or idempotency key not found' USING ERRCODE='P0002';
  END IF;

  IF v_collection.status<>'pending' THEN
    IF v_collection.collection_fingerprint=v_fingerprint
       AND v_collection.collected_by_staff_id=v_actor THEN
      SELECT s.* INTO v_settlement
      FROM public.subscription_vendor_change_settlements s
      WHERE s.id=v_collection.settlement_id;
      RETURN QUERY SELECT v_collection.id,v_collection.settlement_id,v_collection.status,
        v_settlement.vendor_change_id,true;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Surcharge collection was already recorded with a different request' USING ERRCODE='23505';
  END IF;

  SELECT s.* INTO v_settlement
  FROM public.subscription_vendor_change_settlements s
  WHERE s.id=v_collection.settlement_id
  FOR UPDATE;
  IF NOT FOUND OR v_settlement.status<>'pending_collection'
     OR v_settlement.settlement_direction<>'customer_pays'
     OR v_settlement.collection_delivery_date IS DISTINCT FROM v_collection.delivery_date
     OR v_settlement.total_difference_paise<>v_collection.amount_due_paise THEN
    RAISE EXCEPTION 'Surcharge collection is not in a collectible settlement state' USING ERRCODE='23514';
  END IF;

  SELECT d.* INTO v_delivery
  FROM public.subscription_deliveries d
  WHERE d.id=p_delivery_id
    AND d.subscription_id=v_collection.subscription_id
    AND d.delivery_date=v_collection.delivery_date
    AND d.delivery_date<=(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date
    AND d.status='delivered'
    AND d.delivered_at IS NOT NULL
    AND d.assigned_staff_id=v_actor
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the staff member assigned to the delivered subscription route can record this collection' USING ERRCODE='42501';
  END IF;

  v_status:=CASE WHEN p_amount_collected_paise=v_collection.amount_due_paise
                 THEN 'collected' ELSE 'disputed' END;
  UPDATE public.subscription_vendor_change_collections
  SET delivery_id=v_delivery.id,
      amount_collected_paise=p_amount_collected_paise,
      status=v_status,
      assigned_staff_id=v_delivery.assigned_staff_id,
      collected_by_staff_id=v_actor,
      collected_at=pg_catalog.now(),
      receipt_reference=NULLIF(pg_catalog.btrim(p_receipt_reference),''),
      collection_notes=NULLIF(pg_catalog.btrim(p_collection_notes),''),
      collection_fingerprint=v_fingerprint,
      updated_at=pg_catalog.now()
  WHERE id=v_collection.id;

  IF v_status='disputed' THEN
    UPDATE public.subscription_vendor_change_settlements
    SET status='disputed',updated_at=pg_catalog.now()
    WHERE id=v_settlement.id;
    INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
    VALUES(v_actor,'subscription.vendor_change.collection_disputed',
      'subscription_vendor_change_collections',v_collection.id::text,
      pg_catalog.jsonb_build_object('amount_due_paise',v_collection.amount_due_paise),
      pg_catalog.jsonb_build_object('amount_collected_paise',p_amount_collected_paise,
        'delivery_id',v_delivery.id,'reason','Collected amount did not match the exact surcharge due'));
    RETURN QUERY SELECT v_collection.id,v_settlement.id,'disputed'::text,NULL::uuid,false;
    RETURN;
  END IF;

  UPDATE public.subscription_vendor_change_settlements
  SET status='collected',updated_at=pg_catalog.now()
  WHERE id=v_settlement.id;

  v_change_id:=private.activate_subscription_vendor_change(
    v_settlement.id,v_settlement.subscription_id,v_settlement.subscription_item_id,
    v_settlement.new_vendor_id,v_settlement.effective_from,v_settlement.idempotency_key
  );

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.surcharge_collected',
    'subscription_vendor_change_collections',v_collection.id::text,
    pg_catalog.jsonb_build_object('status','pending','amount_due_paise',v_collection.amount_due_paise),
    pg_catalog.jsonb_build_object('status','collected','amount_collected_paise',p_amount_collected_paise,
      'delivery_id',v_delivery.id,'vendor_change_id',v_change_id));
  RETURN QUERY SELECT v_collection.id,v_settlement.id,'collected'::text,v_change_id,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.record_subscription_vendor_change_collection(
  p_collection_id uuid,
  p_delivery_id uuid,
  p_amount_collected_paise bigint,
  p_idempotency_key uuid,
  p_receipt_reference text DEFAULT NULL,
  p_collection_notes text DEFAULT NULL
)
RETURNS TABLE(
  collection_id uuid,
  settlement_id uuid,
  collection_status text,
  vendor_change_id uuid,
  was_replayed boolean
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.record_subscription_vendor_change_collection(
    p_collection_id,p_delivery_id,p_amount_collected_paise,p_idempotency_key,
    p_receipt_reference,p_collection_notes
  );
$function$;

REVOKE ALL ON FUNCTION public.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.record_subscription_vendor_change_collection(uuid,uuid,bigint,uuid,text,text)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.review_subscription_vendor_change_collection(
  p_collection_id uuid,
  p_reason text
)
RETURNS TABLE(collection_id uuid,settlement_id uuid,collection_status text,was_replayed boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_collection public.subscription_vendor_change_collections%ROWTYPE;
  v_settlement public.subscription_vendor_change_settlements%ROWTYPE;
  v_reason text:=NULLIF(pg_catalog.btrim(p_reason),'');
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;
  IF p_collection_id IS NULL OR v_reason IS NULL OR pg_catalog.length(v_reason)<5
     OR pg_catalog.length(v_reason)>500 THEN
    RAISE EXCEPTION 'Collection and a review reason of 5 to 500 characters are required' USING ERRCODE='22023';
  END IF;

  SELECT c.* INTO v_collection
  FROM public.subscription_vendor_change_collections c
  WHERE c.id=p_collection_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Surcharge collection not found' USING ERRCODE='P0002'; END IF;

  SELECT s.* INTO v_settlement
  FROM public.subscription_vendor_change_settlements s
  WHERE s.id=v_collection.settlement_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vendor-change settlement not found' USING ERRCODE='P0002'; END IF;

  IF v_collection.status='rejected' AND v_settlement.status='cancelled' THEN
    RETURN QUERY SELECT v_collection.id,v_settlement.id,'rejected'::text,true;
    RETURN;
  END IF;
  IF v_collection.status<>'disputed' OR v_settlement.status<>'disputed' THEN
    RAISE EXCEPTION 'Only disputed surcharge collections can be rejected by Primary Admin' USING ERRCODE='23514';
  END IF;

  UPDATE public.subscription_vendor_change_collections
  SET status='rejected',reviewed_by_admin_id=v_actor,reviewed_at=pg_catalog.now(),
      review_reason=v_reason,updated_at=pg_catalog.now()
  WHERE id=v_collection.id;
  UPDATE public.subscription_vendor_change_settlements
  SET status='cancelled',updated_at=pg_catalog.now()
  WHERE id=v_settlement.id;

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.collection_rejected',
    'subscription_vendor_change_collections',v_collection.id::text,
    pg_catalog.jsonb_build_object('status','disputed','amount_due_paise',v_collection.amount_due_paise,
      'amount_collected_paise',v_collection.amount_collected_paise),
    pg_catalog.jsonb_build_object('status','rejected','reason',v_reason,
      'settlement_status','cancelled'));
  RETURN QUERY SELECT v_collection.id,v_settlement.id,'rejected'::text,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.review_subscription_vendor_change_collection(uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.review_subscription_vendor_change_collection(
  p_collection_id uuid,
  p_reason text
)
RETURNS TABLE(collection_id uuid,settlement_id uuid,collection_status text,was_replayed boolean)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.review_subscription_vendor_change_collection(p_collection_id,p_reason);
$function$;

REVOKE ALL ON FUNCTION public.review_subscription_vendor_change_collection(uuid,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.review_subscription_vendor_change_collection(uuid,text)
  TO authenticated;

COMMIT;
