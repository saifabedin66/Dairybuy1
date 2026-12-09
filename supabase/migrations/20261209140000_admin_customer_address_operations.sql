-- Admin customer address management: serialized defaults, serviceability, audit, FK-safe removal.
BEGIN;

CREATE OR REPLACE FUNCTION private.admin_manage_customer_address(
  p_operation text,
  p_customer_id uuid,
  p_address_id uuid DEFAULT NULL,
  p_address_type text DEFAULT NULL,
  p_recipient_name text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_address_line1 text DEFAULT NULL,
  p_address_line2 text DEFAULT NULL,
  p_landmark text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_pincode text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_address public.customer_addresses%ROWTYPE;
  v_old jsonb;
  v_new jsonb;
  v_service_area_id uuid;
  v_address_id uuid;
  v_type text := pg_catalog.lower(pg_catalog.btrim(COALESCE(p_address_type, 'home')));
  v_recipient text := pg_catalog.btrim(COALESCE(p_recipient_name, ''));
  v_phone text := pg_catalog.btrim(COALESCE(p_phone, ''));
  v_line1 text := pg_catalog.btrim(COALESCE(p_address_line1, ''));
  v_line2 text := NULLIF(pg_catalog.btrim(COALESCE(p_address_line2, '')), '');
  v_landmark text := NULLIF(pg_catalog.btrim(COALESCE(p_landmark, '')), '');
  v_city text := pg_catalog.btrim(COALESCE(p_city, 'Kolkata'));
  v_state text := pg_catalog.btrim(COALESCE(p_state, 'West Bengal'));
  v_pincode text := pg_catalog.btrim(COALESCE(p_pincode, ''));
BEGIN
  IF auth.uid() IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE = '42501';
  END IF;
  IF p_customer_id IS NULL THEN
    RAISE EXCEPTION 'Customer ID is required' USING ERRCODE = '22023';
  END IF;

  -- Serialize all address/default mutations for one customer.
  PERFORM 1 FROM public.profiles WHERE id = p_customer_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer profile not found' USING ERRCODE = 'P0002';
  END IF;

  IF p_operation NOT IN ('create', 'update', 'set_default', 'delete') THEN
    RAISE EXCEPTION 'Unsupported address operation' USING ERRCODE = '22023';
  END IF;

  IF p_operation IN ('update', 'set_default', 'delete') THEN
    SELECT * INTO v_address
    FROM public.customer_addresses
    WHERE id = p_address_id AND customer_id = p_customer_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Customer address not found' USING ERRCODE = 'P0002';
    END IF;
    v_address_id := v_address.id;
    v_old := pg_catalog.to_jsonb(v_address)
      - 'created_at' - 'updated_at';
  END IF;

  IF p_operation IN ('create', 'update') THEN
    IF v_type NOT IN ('home', 'work', 'other')
       OR v_recipient = '' OR pg_catalog.char_length(v_recipient) > 100
       OR v_phone !~ '^\\+?[1-9][0-9]{7,14}$'
       OR v_line1 = '' OR pg_catalog.char_length(v_line1) > 500
       OR (v_line2 IS NOT NULL AND pg_catalog.char_length(v_line2) > 500)
       OR (v_landmark IS NOT NULL AND pg_catalog.char_length(v_landmark) > 250)
       OR v_city = '' OR pg_catalog.char_length(v_city) > 100
       OR v_state = '' OR pg_catalog.char_length(v_state) > 100
       OR v_pincode !~ '^[0-9]{6}$' THEN
      RAISE EXCEPTION 'Address fields are invalid' USING ERRCODE = '22023';
    END IF;

    SELECT sa.id INTO v_service_area_id
    FROM public.service_areas sa
    JOIN public.service_area_pincodes sp ON sp.service_area_id = sa.id
    WHERE sp.pincode = v_pincode AND sp.is_active = TRUE AND sa.is_active = TRUE
    LIMIT 1;
    IF v_service_area_id IS NULL THEN
      RAISE EXCEPTION 'Pincode is not currently serviceable' USING ERRCODE = '22023';
    END IF;

    IF p_operation = 'create' THEN
      v_address_id := extensions.gen_random_uuid();
      INSERT INTO public.customer_addresses (
        id, customer_id, service_area_id, address_type, recipient_name, phone,
        address_line1, address_line2, landmark, city, state, pincode, is_default
      )
      VALUES (
        v_address_id, p_customer_id, v_service_area_id, v_type, v_recipient, v_phone,
        v_line1, v_line2, v_landmark, v_city, v_state, v_pincode,
        NOT EXISTS (SELECT 1 FROM public.customer_addresses WHERE customer_id = p_customer_id)
      )
      RETURNING * INTO v_address;
      v_old := NULL;
    ELSE
      UPDATE public.customer_addresses
      SET service_area_id = v_service_area_id,
          address_type = v_type,
          recipient_name = v_recipient,
          phone = v_phone,
          address_line1 = v_line1,
          address_line2 = v_line2,
          landmark = v_landmark,
          city = v_city,
          state = v_state,
          pincode = v_pincode,
          updated_at = pg_catalog.now()
      WHERE id = v_address_id AND customer_id = p_customer_id
      RETURNING * INTO v_address;
    END IF;

    v_new := pg_catalog.to_jsonb(v_address) - 'created_at' - 'updated_at';
    PERFORM private.write_admin_audit_log(
      CASE WHEN p_operation = 'create' THEN 'customer.address.created' ELSE 'customer.address.updated' END,
      'customer_addresses', v_address_id::text, v_old, v_new
    );
    RETURN v_address_id;
  END IF;

  IF p_operation = 'set_default' THEN
    UPDATE public.customer_addresses
    SET is_default = FALSE, updated_at = pg_catalog.now()
    WHERE customer_id = p_customer_id AND is_default = TRUE AND id <> v_address_id;
    UPDATE public.customer_addresses
    SET is_default = TRUE, updated_at = pg_catalog.now()
    WHERE id = v_address_id AND customer_id = p_customer_id
    RETURNING * INTO v_address;
    v_new := pg_catalog.to_jsonb(v_address) - 'created_at' - 'updated_at';
    PERFORM private.write_admin_audit_log(
      'customer.address.default_changed', 'customer_addresses', v_address_id::text, v_old, v_new
    );
    RETURN v_address_id;
  END IF;

  -- The existing RESTRICT FKs on orders/subscriptions deliberately protect referenced addresses.
  DELETE FROM public.customer_addresses
  WHERE id = v_address_id AND customer_id = p_customer_id;
  IF v_address.is_default THEN
    UPDATE public.customer_addresses
    SET is_default = TRUE, updated_at = pg_catalog.now()
    WHERE id = (
      SELECT id FROM public.customer_addresses
      WHERE customer_id = p_customer_id
      ORDER BY created_at DESC, id DESC
      LIMIT 1
    );
  END IF;
  PERFORM private.write_admin_audit_log(
    'customer.address.deleted', 'customer_addresses', v_address_id::text, v_old,
    pg_catalog.jsonb_build_object('deleted', TRUE, 'replacement_default_selected', v_address.is_default)
  );
  RETURN v_address_id;
EXCEPTION
  WHEN foreign_key_violation THEN
    RAISE EXCEPTION 'Address is linked to an order or subscription and cannot be deleted'
      USING ERRCODE = '23503';
END;
$function$;

REVOKE ALL ON FUNCTION private.admin_manage_customer_address(
  text,uuid,uuid,text,text,text,text,text,text,text,text,text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_manage_customer_address(
  p_operation text,
  p_customer_id uuid,
  p_address_id uuid DEFAULT NULL,
  p_address_type text DEFAULT NULL,
  p_recipient_name text DEFAULT NULL,
  p_phone text DEFAULT NULL,
  p_address_line1 text DEFAULT NULL,
  p_address_line2 text DEFAULT NULL,
  p_landmark text DEFAULT NULL,
  p_city text DEFAULT NULL,
  p_state text DEFAULT NULL,
  p_pincode text DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.admin_manage_customer_address(
    p_operation, p_customer_id, p_address_id, p_address_type, p_recipient_name,
    p_phone, p_address_line1, p_address_line2, p_landmark, p_city, p_state, p_pincode
  );
$function$;

REVOKE ALL ON FUNCTION public.admin_manage_customer_address(
  text,uuid,uuid,text,text,text,text,text,text,text,text,text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_manage_customer_address(
  text,uuid,uuid,text,text,text,text,text,text,text,text,text
) TO authenticated;

COMMENT ON FUNCTION public.admin_manage_customer_address(
  text,uuid,uuid,text,text,text,text,text,text,text,text,text
) IS 'Primary Admin-only audited customer address CRUD/default operation. Serviceability is checked in-database; order/subscription FK references prevent deletion.';

COMMIT;
