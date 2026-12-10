-- Gate 2: repair the authenticated Admin customer RPC entry-point boundary.
-- The private implementations independently enforce auth.uid(), Primary Admin
-- authorization, input validation, and audit logging. The public wrappers must
-- run as their trusted owner so authenticated callers do not need direct
-- EXECUTE privileges on private implementation functions.
BEGIN;

CREATE OR REPLACE FUNCTION public.admin_update_customer_profile(
  p_customer_id uuid,
  p_full_name text,
  p_phone text
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT private.admin_update_customer_profile(p_customer_id, p_full_name, p_phone);
$function$;

REVOKE ALL ON FUNCTION public.admin_update_customer_profile(uuid,text,text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.admin_update_customer_profile(uuid,text,text)
  TO authenticated;

COMMENT ON FUNCTION public.admin_update_customer_profile(uuid,text,text) IS
  'Primary Admin-only audited update of customer full_name and phone. SECURITY DEFINER wrapper delegates to a private implementation that independently enforces authorization. Email and Auth identity are immutable through this operation.';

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
SECURITY DEFINER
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
) IS
  'Primary Admin-only audited customer address CRUD/default operation. SECURITY DEFINER wrapper delegates to a private implementation that independently enforces authorization and serviceability.';

COMMIT;
