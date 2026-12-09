-- Admin customer profile editing: Primary Admin only, audited and narrowly scoped.
BEGIN;

CREATE OR REPLACE FUNCTION private.admin_update_customer_profile(
  p_customer_id uuid,
  p_full_name text,
  p_phone text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_old_name text;
  v_old_phone text;
  v_name text := pg_catalog.btrim(COALESCE(p_full_name, ''));
  v_phone text := NULLIF(pg_catalog.btrim(COALESCE(p_phone, '')), '');
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required'
      USING ERRCODE = '42501';
  END IF;

  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer ID is required' USING ERRCODE = '22023';
  END IF;
  IF v_name = '' OR pg_catalog.char_length(v_name) > 120 THEN
    RAISE EXCEPTION 'Customer name must be between 1 and 120 characters'
      USING ERRCODE = '22023';
  END IF;
  IF v_phone IS NOT NULL AND (pg_catalog.char_length(v_phone) > 20 OR v_phone !~ '^[+0-9 ()-]{7,20}$') THEN
    RAISE EXCEPTION 'Customer phone format is invalid' USING ERRCODE = '22023';
  END IF;

  SELECT full_name, phone INTO v_old_name, v_old_phone
  FROM public.profiles
  WHERE id = p_customer_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF v_old_name IS NOT DISTINCT FROM v_name AND v_old_phone IS NOT DISTINCT FROM v_phone THEN
    RETURN;
  END IF;

  UPDATE public.profiles
  SET full_name = v_name,
      phone = v_phone,
      updated_at = pg_catalog.now()
  WHERE id = p_customer_id;

  PERFORM private.write_admin_audit_log(
    'customer.profile.updated',
    'profiles',
    p_customer_id::text,
    pg_catalog.jsonb_build_object('full_name', v_old_name, 'phone', v_old_phone),
    pg_catalog.jsonb_build_object('full_name', v_name, 'phone', v_phone)
  );
END;
$function$;

REVOKE ALL ON FUNCTION private.admin_update_customer_profile(uuid,text,text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_update_customer_profile(
  p_customer_id uuid,
  p_full_name text,
  p_phone text
)
RETURNS void
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.admin_update_customer_profile(p_customer_id, p_full_name, p_phone);
$function$;

REVOKE ALL ON FUNCTION public.admin_update_customer_profile(uuid,text,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_customer_profile(uuid,text,text)
  TO authenticated;

COMMENT ON FUNCTION public.admin_update_customer_profile(uuid,text,text) IS
  'Primary Admin-only audited update of customer full_name and phone. Email and Auth identity are immutable through this operation.';

COMMIT;
