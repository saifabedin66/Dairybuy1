-- P3.3 hardening: bind handover idempotency keys to their exact payload and
-- provide a bounded, stable page contract for the Admin COD financial report.
BEGIN;

ALTER TABLE public.delivery_cash_handovers
  ADD COLUMN IF NOT EXISTS request_fingerprint text;

-- Backfill pre-existing batches from their immutable collection membership and
-- recorded received amount before making the fingerprint mandatory.
UPDATE public.delivery_cash_handovers h
SET request_fingerprint = pg_catalog.md5(
  COALESCE((
    SELECT pg_catalog.string_agg(i.collection_id::text, ',' ORDER BY i.collection_id)
    FROM public.delivery_cash_handover_items i
    WHERE i.handover_id = h.id
  ), '') || '|' || h.received_amount_paise::text
)
WHERE h.request_fingerprint IS NULL;

ALTER TABLE public.delivery_cash_handovers
  ALTER COLUMN request_fingerprint SET NOT NULL;

DO $constraints$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid='public.delivery_cash_handovers'::regclass
      AND conname='delivery_cash_handovers_request_fingerprint_check'
  ) THEN
    ALTER TABLE public.delivery_cash_handovers
      ADD CONSTRAINT delivery_cash_handovers_request_fingerprint_check
      CHECK (request_fingerprint ~ '^[0-9a-f]{32}$');
  END IF;
END;
$constraints$;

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

  RETURN QUERY SELECT v_handover_id,v_number,v_expected,p_received_amount_paise,'submitted'::text,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.submit_delivery_cash_handover(uuid[],integer,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.submit_delivery_cash_handover(
  p_collection_ids uuid[],p_received_amount_paise integer,p_idempotency_key uuid
)
RETURNS TABLE(handover_id uuid,handover_number text,expected_amount_paise bigint,
  received_amount_paise bigint,handover_status text,was_replayed boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = ''
AS $wrapper$
  SELECT * FROM private.submit_delivery_cash_handover(
    p_collection_ids,p_received_amount_paise,p_idempotency_key
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.submit_delivery_cash_handover(uuid[],integer,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.submit_delivery_cash_handover(uuid[],integer,uuid)
  TO authenticated;

-- A separate paginated RPC keeps the established four-argument report
-- contract intact for any existing internal callers.
CREATE OR REPLACE FUNCTION private.get_admin_cod_financial_report_page(
  p_from_date date,p_to_date date,p_service_area_id uuid,p_staff_id uuid,
  p_limit integer,p_offset integer
)
RETURNS TABLE(
  order_id uuid,order_number text,business_date date,service_area_id uuid,service_area_name text,
  delivery_slot text,staff_id uuid,staff_name text,collection_id uuid,collection_status text,
  amount_collected_paise integer,order_total_paise integer,variance_paise integer,
  collected_at timestamptz,handover_id uuid,handover_number text,handover_status text,
  handover_expected_paise bigint,handover_received_paise bigint,total_count bigint
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only owner/admin can view COD financial reports' USING ERRCODE='42501';
  END IF;
  IF p_from_date IS NULL OR p_to_date IS NULL OR p_from_date>p_to_date
     OR p_to_date-p_from_date>366 OR p_limit IS NULL OR p_limit<1 OR p_limit>100
     OR p_offset IS NULL OR p_offset<0 OR p_offset>100000 THEN
    RAISE EXCEPTION 'Valid date range and bounded page parameters are required' USING ERRCODE='22023';
  END IF;

  RETURN QUERY
  SELECT o.id,o.order_number::text,o.delivery_date,o.service_area_id,sa.name::text,
    ds.label::text,c.collected_by_staff_id,
    COALESCE(pr.full_name,au.email,'Not recorded')::text,
    c.id,COALESCE(c.status,'not_recorded'),COALESCE(c.amount_collected_paise,0),
    o.total_paise,(COALESCE(c.amount_collected_paise,0)-o.total_paise),c.collected_at,
    h.id,h.handover_number,h.status,h.expected_amount_paise,h.received_amount_paise,
    pg_catalog.count(*) OVER() AS total_count
  FROM public.orders o
  JOIN public.service_areas sa ON sa.id=o.service_area_id
  JOIN public.delivery_slots ds ON ds.id=o.delivery_slot_id
  LEFT JOIN public.cod_collections c ON c.order_id=o.id
  LEFT JOIN public.profiles pr ON pr.id=c.collected_by_staff_id
  LEFT JOIN auth.users au ON au.id=c.collected_by_staff_id
  LEFT JOIN public.delivery_cash_handover_items hi ON hi.collection_id=c.id
  LEFT JOIN public.delivery_cash_handovers h ON h.id=hi.handover_id
  WHERE o.order_type='one_time' AND o.payment_method='cod' AND o.status='delivered'
    AND o.delivery_date BETWEEN p_from_date AND p_to_date
    AND (p_service_area_id IS NULL OR o.service_area_id=p_service_area_id)
    AND (p_staff_id IS NULL OR c.collected_by_staff_id=p_staff_id)
  ORDER BY o.delivery_date DESC,c.collected_at DESC NULLS LAST,o.id
  LIMIT p_limit OFFSET p_offset;
END;
$function$;

REVOKE ALL ON FUNCTION private.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.get_admin_cod_financial_report_page(
  p_from_date date,p_to_date date,p_service_area_id uuid,p_staff_id uuid,
  p_limit integer,p_offset integer
)
RETURNS TABLE(
  order_id uuid,order_number text,business_date date,service_area_id uuid,service_area_name text,
  delivery_slot text,staff_id uuid,staff_name text,collection_id uuid,collection_status text,
  amount_collected_paise integer,order_total_paise integer,variance_paise integer,
  collected_at timestamptz,handover_id uuid,handover_number text,handover_status text,
  handover_expected_paise bigint,handover_received_paise bigint,total_count bigint
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $wrapper$
  SELECT * FROM private.get_admin_cod_financial_report_page(
    p_from_date,p_to_date,p_service_area_id,p_staff_id,p_limit,p_offset
  );
$wrapper$;

REVOKE ALL ON FUNCTION public.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.get_admin_cod_financial_report_page(date,date,uuid,uuid,integer,integer)
  TO authenticated;

COMMIT;
