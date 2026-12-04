BEGIN;

-- P3.3 runtime fix: the public result contract exposes received_amount_paise
-- as bigint, so the private PL/pgSQL implementation must return bigint too.
CREATE OR REPLACE FUNCTION private.submit_delivery_cash_handover(
  p_collection_ids uuid[], p_received_amount_paise integer, p_idempotency_key uuid
)
RETURNS TABLE(handover_id uuid,handover_number text,expected_amount_paise bigint,
  received_amount_paise bigint,handover_status text,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_existing public.delivery_cash_handovers%ROWTYPE;
  v_first public.orders%ROWTYPE;
  v_collection public.cod_collections%ROWTYPE;
  v_expected bigint := 0;
  v_count integer := 0;
  v_slot uuid;
  v_area uuid;
  v_date date;
  v_handover_id uuid;
  v_number text;
  v_collection_id uuid;
  v_fingerprint text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_collection_ids IS NULL OR cardinality(p_collection_ids)<1 OR cardinality(p_collection_ids)>200
     OR p_received_amount_paise IS NULL OR p_received_amount_paise<0 OR p_idempotency_key IS NULL
     OR cardinality(p_collection_ids)<>(SELECT count(DISTINCT u.collection_id)::integer FROM unnest(p_collection_ids) AS u(collection_id)) THEN
    RAISE EXCEPTION 'Valid unique collection IDs, received amount and idempotency key are required' USING ERRCODE='22023';
  END IF;

  SELECT pg_catalog.md5(
    pg_catalog.array_to_string(
      ARRAY(SELECT u.collection_id::text FROM unnest(p_collection_ids) AS u(collection_id)
            ORDER BY u.collection_id), ','
    ) || '|' || p_received_amount_paise::text
  ) INTO v_fingerprint;

  -- Serialize the first request for this actor/key too; SELECT FOR UPDATE
  -- alone cannot lock a row that does not exist yet.
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text||':cod-cash-handover:'||p_idempotency_key::text,0)
  );

  SELECT h.* INTO v_existing
  FROM public.delivery_cash_handovers h
  WHERE h.idempotency_key=p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.staff_id<>v_actor THEN
      RAISE EXCEPTION 'Handover idempotency key belongs to another operator' USING ERRCODE='42501';
    END IF;
    IF v_existing.request_fingerprint<>v_fingerprint THEN
      RAISE EXCEPTION 'Handover idempotency key was already used with a different request' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_existing.handover_number,v_existing.expected_amount_paise,
      v_existing.received_amount_paise,v_existing.status,true;
    RETURN;
  END IF;

  FOREACH v_collection_id IN ARRAY p_collection_ids LOOP
    SELECT c.* INTO v_collection FROM public.cod_collections c
      WHERE c.id=v_collection_id;
    IF NOT FOUND OR v_collection.collected_by_staff_id<>v_actor THEN
      RAISE EXCEPTION 'Every collection must belong to the authenticated delivery operator' USING ERRCODE='42501';
    END IF;
    SELECT o.* INTO v_first FROM public.orders o WHERE o.id=v_collection.order_id FOR UPDATE;
    IF NOT FOUND OR v_first.order_type<>'one_time' OR v_first.payment_method<>'cod'
       OR v_first.status<>'delivered' THEN
      RAISE EXCEPTION 'Only delivered one-time COD collections can be handed over' USING ERRCODE='23514';
    END IF;
    SELECT c.* INTO v_collection FROM public.cod_collections c
      WHERE c.id=v_collection_id FOR UPDATE;
    IF v_collection.collected_by_staff_id<>v_actor THEN
      RAISE EXCEPTION 'Collection ownership changed during handover submission' USING ERRCODE='42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.delivery_assignment_orders dao
      JOIN public.delivery_assignments da ON da.id=dao.delivery_assignment_id
      WHERE dao.order_id=v_first.id AND da.staff_id=v_actor
        AND da.delivery_date=v_first.delivery_date
        AND da.delivery_slot_id=v_first.delivery_slot_id
        AND da.service_area_id=v_first.service_area_id
    ) THEN RAISE EXCEPTION 'Collection is not linked to the operator delivery assignment' USING ERRCODE='42501'; END IF;

    IF v_count=0 THEN
      v_date:=v_first.delivery_date; v_slot:=v_first.delivery_slot_id; v_area:=v_first.service_area_id;
    ELSIF v_date<>v_first.delivery_date OR v_slot<>v_first.delivery_slot_id OR v_area<>v_first.service_area_id THEN
      RAISE EXCEPTION 'A handover batch must use one delivery date, slot and service area' USING ERRCODE='22023';
    END IF;
    IF EXISTS (SELECT 1 FROM public.delivery_cash_handover_items i WHERE i.collection_id=v_collection.id) THEN
      RAISE EXCEPTION 'A collection has already been submitted in a handover batch' USING ERRCODE='23505';
    END IF;
    v_expected:=v_expected+v_collection.amount_collected_paise;
    v_count:=v_count+1;
  END LOOP;

  v_handover_id:=gen_random_uuid();
  v_number:='DBH-'||to_char(clock_timestamp() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD')||'-'||upper(substr(replace(v_handover_id::text,'-',''),1,8));
  INSERT INTO public.delivery_cash_handovers(
    id,handover_number,idempotency_key,request_fingerprint,staff_id,business_date,
    delivery_slot_id,service_area_id,expected_amount_paise,received_amount_paise,submitted_by,status
  ) VALUES (
    v_handover_id,v_number,p_idempotency_key,v_fingerprint,v_actor,v_date,
    v_slot,v_area,v_expected,p_received_amount_paise,v_actor,'submitted'
  );

  INSERT INTO public.delivery_cash_handover_items(handover_id,collection_id,amount_paise)
  SELECT v_handover_id,c.id,c.amount_collected_paise
  FROM public.cod_collections c WHERE c.id=ANY(p_collection_ids);

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'cod_cash_handover.submitted','delivery_cash_handovers',v_handover_id::text,NULL,
    pg_catalog.jsonb_build_object('handover_number',v_number,'staff_id',v_actor,
      'expected_amount_paise',v_expected,'received_amount_paise',p_received_amount_paise,
      'collection_count',v_count,'request_fingerprint',v_fingerprint,'status','submitted'));

  RETURN QUERY SELECT v_handover_id,v_number,v_expected,p_received_amount_paise::bigint,'submitted'::text,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.submit_delivery_cash_handover(uuid[],integer,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
