BEGIN;
CREATE OR REPLACE FUNCTION private.admin_save_delivery_slot(
 p_slot_id uuid,
 p_label text,
 p_start_time time,
 p_end_time time,
 p_order_cutoff_time time,
 p_cancellation_deadline_time time,
 p_is_active boolean
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
 v_slot public.delivery_slots%ROWTYPE;
 v_old jsonb;
 v_new jsonb;
 v_label text := pg_catalog.btrim(COALESCE(p_label,''));
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
  RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
 END IF;
 IF p_slot_id IS NULL OR v_label='' OR char_length(v_label)>50
  OR p_start_time IS NULL OR p_end_time IS NULL OR p_order_cutoff_time IS NULL OR p_cancellation_deadline_time IS NULL
  OR p_is_active IS NULL THEN
  RAISE EXCEPTION 'Delivery slot fields are invalid' USING ERRCODE='22023';
 END IF;
 IF p_start_time >= p_end_time THEN
  RAISE EXCEPTION 'Delivery slot start time must be before end time' USING ERRCODE='22023';
 END IF;
 IF p_order_cutoff_time > p_start_time THEN
  RAISE EXCEPTION 'Order cutoff must be at or before the slot start time' USING ERRCODE='22023';
 END IF;
 IF p_cancellation_deadline_time > p_start_time THEN
  RAISE EXCEPTION 'Cancellation deadline must be at or before the slot start time' USING ERRCODE='22023';
 END IF;

 PERFORM pg_advisory_xact_lock(hashtextextended('dairybuy:delivery-slot-management',0));
 SELECT * INTO v_slot FROM public.delivery_slots WHERE id=p_slot_id FOR UPDATE;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Delivery slot not found' USING ERRCODE='P0002';
 END IF;
 v_old := to_jsonb(v_slot)-'created_at';

 IF v_slot.id = '00000000-0000-0000-0000-000000000011'::uuid THEN
  IF v_label <> 'Morning' OR p_start_time <> TIME '08:00'
     OR p_end_time <> TIME '11:00' OR p_order_cutoff_time <> TIME '07:00'
     OR p_cancellation_deadline_time <> TIME '07:00' OR p_is_active IS DISTINCT FROM TRUE THEN
   RAISE EXCEPTION 'Morning delivery slot is permanently fixed to 08:00–11:00 with 07:00 deadlines and must remain active'
     USING ERRCODE='23514';
  END IF;
 ELSIF v_slot.id = '00000000-0000-0000-0000-000000000012'::uuid THEN
  IF v_label <> 'Evening' OR p_start_time <> TIME '17:00'
     OR p_end_time <> TIME '21:00' OR p_order_cutoff_time <> TIME '16:00'
     OR p_cancellation_deadline_time <> TIME '16:00' OR p_is_active IS DISTINCT FROM TRUE THEN
   RAISE EXCEPTION 'Evening delivery slot is permanently fixed to 17:00–21:00 with 16:00 deadlines and must remain active'
     USING ERRCODE='23514';
  END IF;
 ELSE
  RAISE EXCEPTION 'Only the two finalized delivery slots may be managed'
    USING ERRCODE='23514';
 END IF;

 IF v_slot.is_active AND p_is_active = FALSE THEN
  IF (SELECT count(*) FROM public.delivery_slots WHERE is_active = TRUE AND id <> p_slot_id) < 1 THEN
   RAISE EXCEPTION 'At least one delivery slot must remain active' USING ERRCODE='23514';
  END IF;
 END IF;

 UPDATE public.delivery_slots
 SET label=v_label,
     start_time=p_start_time,
     end_time=p_end_time,
     order_cutoff_time=p_order_cutoff_time,
     cancellation_deadline_time=p_cancellation_deadline_time,
     is_active=p_is_active
 WHERE id=p_slot_id
 RETURNING * INTO v_slot;

 v_new := to_jsonb(v_slot)-'created_at';
 PERFORM private.write_admin_audit_log(
  'delivery_slot.updated','delivery_slots',v_slot.id::text,v_old,v_new
 );
 RETURN v_slot.id;
END;
$function$;

REVOKE ALL ON FUNCTION private.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.admin_save_delivery_slot(
 p_slot_id uuid,
 p_label text,
 p_start_time time,
 p_end_time time,
 p_order_cutoff_time time,
 p_cancellation_deadline_time time,
 p_is_active boolean
) RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
 SELECT private.admin_save_delivery_slot(
  p_slot_id,p_label,p_start_time,p_end_time,p_order_cutoff_time,p_cancellation_deadline_time,p_is_active
 );
$function$;

REVOKE ALL ON FUNCTION public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean) TO authenticated;
COMMENT ON FUNCTION public.admin_save_delivery_slot(uuid,text,time,time,time,time,boolean) IS 'Primary Admin-only transactional delivery-slot configuration update with audit history. Historical orders/subscriptions retain their stored snapshots and IDs.';

DO $policy_cleanup$
DECLARE
 v_policy record;
BEGIN
 FOR v_policy IN
  SELECT schemaname, tablename, policyname
  FROM pg_catalog.pg_policies
  WHERE schemaname='public'
   AND tablename='delivery_slots'
   AND cmd IN ('INSERT','UPDATE','DELETE','ALL')
 LOOP
  EXECUTE pg_catalog.format('DROP POLICY %I ON %I.%I',v_policy.policyname,v_policy.schemaname,v_policy.tablename);
 END LOOP;
END;
$policy_cleanup$;

ALTER TABLE public.delivery_slots
 ADD CONSTRAINT delivery_slots_fixed_schedule_check
 CHECK (
  (id = '00000000-0000-0000-0000-000000000011'::uuid
   AND label = 'Morning' AND start_time = TIME '08:00' AND end_time = TIME '11:00'
   AND order_cutoff_time = TIME '07:00' AND cancellation_deadline_time = TIME '07:00'
   AND is_active = TRUE)
  OR
  (id = '00000000-0000-0000-0000-000000000012'::uuid
   AND label = 'Evening' AND start_time = TIME '17:00' AND end_time = TIME '21:00'
   AND order_cutoff_time = TIME '16:00' AND cancellation_deadline_time = TIME '16:00'
   AND is_active = TRUE)
 );

REVOKE ALL PRIVILEGES ON TABLE public.delivery_slots FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.delivery_slots TO anon, authenticated, service_role;
COMMIT;
