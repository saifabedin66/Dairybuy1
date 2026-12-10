BEGIN;
CREATE OR REPLACE FUNCTION private.admin_save_service_area(
 p_operation text, p_area_id uuid DEFAULT NULL, p_code text DEFAULT NULL,
 p_name text DEFAULT NULL, p_city text DEFAULT NULL, p_state text DEFAULT NULL,
 p_description text DEFAULT NULL, p_is_active boolean DEFAULT TRUE,
 p_pincodes text[] DEFAULT ARRAY[]::text[]
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
 v_area_id uuid; v_area public.service_areas%ROWTYPE; v_old jsonb; v_new jsonb;
 v_code text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_code,'')));
 v_name text := pg_catalog.btrim(COALESCE(p_name,''));
 v_city text := pg_catalog.btrim(COALESCE(p_city,'Kolkata'));
 v_state text := pg_catalog.btrim(COALESCE(p_state,'West Bengal'));
 v_description text := NULLIF(pg_catalog.btrim(COALESCE(p_description,'')),'');
 v_pincodes text[]; v_pincode text; v_existing_area_id uuid; v_existing_area_active boolean;
BEGIN
 IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
  RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
 END IF;
 IF p_operation IS NULL OR p_operation NOT IN ('create','update') THEN
  RAISE EXCEPTION 'Unsupported service area operation' USING ERRCODE='22023';
 END IF;
 IF v_code !~ '^[a-z0-9]+(-[a-z0-9]+)*$' OR char_length(v_code)>50
  OR v_name='' OR char_length(v_name)>100 OR v_city='' OR char_length(v_city)>100
  OR v_state='' OR char_length(v_state)>100
  OR (v_description IS NOT NULL AND char_length(v_description)>500)
  OR p_is_active IS NULL THEN
  RAISE EXCEPTION 'Service area fields are invalid' USING ERRCODE='22023';
 END IF;
 SELECT COALESCE(array_agg(DISTINCT btrim(pin) ORDER BY btrim(pin)),ARRAY[]::text[])
 INTO v_pincodes
 FROM unnest(COALESCE(p_pincodes,ARRAY[]::text[])) AS pin
 WHERE btrim(pin)<>'';
 IF cardinality(v_pincodes)>100 OR (p_is_active AND cardinality(v_pincodes)=0)
  OR EXISTS(SELECT 1 FROM unnest(v_pincodes) AS pin WHERE pin !~ '^[0-9]{6}$')
  OR cardinality(v_pincodes)<>(SELECT count(*)::integer FROM unnest(COALESCE(p_pincodes,ARRAY[]::text[])) AS pin WHERE btrim(pin)<>'') THEN
  RAISE EXCEPTION 'Provide up to 100 unique six-digit pincodes; active areas require at least one' USING ERRCODE='22023';
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('dairybuy:service-area-management',0));
 IF p_operation='update' THEN
  IF p_area_id IS NULL THEN RAISE EXCEPTION 'Service area ID is required' USING ERRCODE='22023'; END IF;
  SELECT * INTO v_area FROM public.service_areas WHERE id=p_area_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Service area not found' USING ERRCODE='P0002'; END IF;
  v_area_id:=v_area.id;
  v_old:=to_jsonb(v_area)-'created_at'-'updated_at';
  v_old:=v_old||jsonb_build_object('pincodes',COALESCE((SELECT jsonb_agg(sp.pincode ORDER BY sp.pincode) FROM public.service_area_pincodes sp WHERE sp.service_area_id=v_area_id AND sp.is_active),'[]'::jsonb));
 ELSE
  IF p_area_id IS NOT NULL THEN RAISE EXCEPTION 'New service areas must not supply an ID' USING ERRCODE='22023'; END IF;
  v_area_id:=gen_random_uuid(); v_old:=NULL;
 END IF;
 IF EXISTS(SELECT 1 FROM public.service_areas sa WHERE sa.code=v_code AND sa.id<>v_area_id) THEN
  RAISE EXCEPTION 'Service area code is already in use' USING ERRCODE='23505';
 END IF;
 SELECT sp.service_area_id,sa.is_active INTO v_existing_area_id,v_existing_area_active
 FROM public.service_area_pincodes sp JOIN public.service_areas sa ON sa.id=sp.service_area_id
 WHERE sp.pincode=ANY(v_pincodes) AND sp.service_area_id<>v_area_id AND sp.is_active
 ORDER BY sp.pincode LIMIT 1 FOR UPDATE OF sp,sa;
 IF FOUND AND v_existing_area_active THEN
  RAISE EXCEPTION 'A pincode is already assigned to another active service area' USING ERRCODE='23505';
 END IF;
 IF p_operation='create' THEN
  INSERT INTO public.service_areas(id,code,name,city,state,description,is_active)
  VALUES(v_area_id,v_code,v_name,v_city,v_state,v_description,p_is_active) RETURNING * INTO v_area;
 ELSE
  UPDATE public.service_areas SET code=v_code,name=v_name,city=v_city,state=v_state,
   description=v_description,is_active=p_is_active,updated_at=now()
  WHERE id=v_area_id RETURNING * INTO v_area;
 END IF;
 UPDATE public.service_area_pincodes SET is_active=FALSE
 WHERE service_area_id=v_area_id AND (NOT p_is_active OR NOT(pincode=ANY(v_pincodes))) AND is_active;
 FOREACH v_pincode IN ARRAY v_pincodes LOOP
  SELECT sp.service_area_id INTO v_existing_area_id FROM public.service_area_pincodes sp
  WHERE sp.pincode=v_pincode FOR UPDATE;
  IF FOUND THEN
   UPDATE public.service_area_pincodes SET service_area_id=v_area_id,is_active=p_is_active WHERE pincode=v_pincode;
  ELSE
   INSERT INTO public.service_area_pincodes(service_area_id,pincode,is_active) VALUES(v_area_id,v_pincode,p_is_active);
  END IF;
 END LOOP;
 v_new:=(to_jsonb(v_area)-'created_at'-'updated_at')||jsonb_build_object('pincodes',v_pincodes);
 PERFORM private.write_admin_audit_log(
  CASE WHEN p_operation='create' THEN 'service_area.created' ELSE 'service_area.updated' END,
  'service_areas',v_area_id::text,v_old,v_new
 );
 RETURN v_area_id;
END;
$function$;
REVOKE ALL ON FUNCTION private.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[]) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.admin_save_service_area(
 p_operation text,p_area_id uuid DEFAULT NULL,p_code text DEFAULT NULL,
 p_name text DEFAULT NULL,p_city text DEFAULT NULL,p_state text DEFAULT NULL,
 p_description text DEFAULT NULL,p_is_active boolean DEFAULT TRUE,p_pincodes text[] DEFAULT ARRAY[]::text[]
) RETURNS uuid LANGUAGE sql SECURITY INVOKER SET search_path=''
AS $function$ SELECT private.admin_save_service_area(p_operation,p_area_id,p_code,p_name,p_city,p_state,p_description,p_is_active,p_pincodes); $function$;
REVOKE ALL ON FUNCTION public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[]) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[]) TO authenticated;
COMMENT ON FUNCTION public.admin_save_service_area(text,uuid,text,text,text,text,text,boolean,text[]) IS 'Primary Admin-only transactional service-area and pincode management with ownership serialization and immutable audit history.';

-- Remove every legacy write policy regardless of its historical name; only the audited RPC may mutate these tables.
DO $policy_cleanup$
DECLARE
 v_policy record;
BEGIN
 FOR v_policy IN
  SELECT schemaname, tablename, policyname
  FROM pg_catalog.pg_policies
  WHERE schemaname='public'
   AND tablename IN ('service_areas','service_area_pincodes')
   AND cmd IN ('INSERT','UPDATE','DELETE','ALL')
 LOOP
  EXECUTE pg_catalog.format('DROP POLICY %I ON %I.%I',v_policy.policyname,v_policy.schemaname,v_policy.tablename);
 END LOOP;
END;
$policy_cleanup$;

-- Preserve read access for storefront/Admin and trusted server-side readers, while removing direct writes and TRUNCATE.
REVOKE ALL PRIVILEGES ON TABLE public.service_areas, public.service_area_pincodes FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT ON TABLE public.service_areas, public.service_area_pincodes TO anon, authenticated, service_role;
COMMIT;
