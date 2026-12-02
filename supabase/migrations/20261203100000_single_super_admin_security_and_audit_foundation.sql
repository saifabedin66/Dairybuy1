-- P0: enforce the single, verified Dairybuy Super Admin identity.
-- The recovery email is intentionally not provisioned as an Auth user or Admin.
-- This migration changes database authorization; production application is separately gated.
BEGIN;

-- Keep the role-provisioning operation repeatable but unavailable to API roles.
-- The migration owner is the only caller; it selects the verified primary email
-- and never accepts a caller-supplied user ID or email.
CREATE OR REPLACE FUNCTION private.provision_primary_admin()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_primary_admin_id uuid;
  v_email_confirmed_at timestamptz;
BEGIN
  SELECT u.id, u.email_confirmed_at
    INTO v_primary_admin_id, v_email_confirmed_at
  FROM auth.users AS u
  WHERE pg_catalog.lower(u.email) = 'dairybuy@gmail.com'
  ORDER BY u.created_at
  LIMIT 1;

  IF v_primary_admin_id IS NULL THEN
    IF EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE role IN ('owner'::public.user_role_enum, 'admin'::public.user_role_enum)
    ) THEN
      RAISE EXCEPTION
        'Primary Admin Dairybuy@gmail.com is missing; refusing to demote existing privileged identities';
    END IF;
    RETURN;
  END IF;

  IF v_email_confirmed_at IS NULL THEN
    RAISE EXCEPTION
      'Primary Admin Dairybuy@gmail.com must have a verified email before Admin provisioning';
  END IF;

  INSERT INTO public.user_roles (user_id, role)
  SELECT DISTINCT ur.user_id, 'customer'::public.user_role_enum
  FROM public.user_roles AS ur
  WHERE ur.role IN ('owner'::public.user_role_enum, 'admin'::public.user_role_enum)
    AND ur.user_id <> v_primary_admin_id
  ON CONFLICT (user_id, role) DO NOTHING;

  DELETE FROM public.user_roles
  WHERE role IN ('owner'::public.user_role_enum, 'admin'::public.user_role_enum)
    AND user_id <> v_primary_admin_id;

  DELETE FROM public.user_roles
  WHERE user_id = v_primary_admin_id
    AND role <> 'admin'::public.user_role_enum;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (v_primary_admin_id, 'admin'::public.user_role_enum)
  ON CONFLICT (user_id, role) DO NOTHING;
END;
$function$;

REVOKE ALL ON FUNCTION private.provision_primary_admin()
  FROM PUBLIC, anon, authenticated, service_role;

SELECT private.provision_primary_admin();

-- A constant-valued partial unique index allows at most one Admin role row.
CREATE UNIQUE INDEX IF NOT EXISTS user_roles_single_admin_idx
  ON public.user_roles ((role))
  WHERE role = 'admin'::public.user_role_enum;

-- Authenticated users may read their own role (or the primary Admin may read
-- roles under the existing SELECT policy), but role provisioning is not an
-- application-side operation. New signups remain customer-only via the
-- trusted auth.users trigger.
DROP POLICY IF EXISTS user_roles_manage_admin_owner ON public.user_roles;
DROP POLICY IF EXISTS user_roles_manage_admin_owner_insert ON public.user_roles;
DROP POLICY IF EXISTS user_roles_manage_admin_owner_update ON public.user_roles;
DROP POLICY IF EXISTS user_roles_manage_admin_owner_delete ON public.user_roles;

REVOKE ALL ON TABLE public.user_roles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.user_roles TO authenticated;

-- Keep the legacy function names to avoid breaking existing policies/RPCs,
-- but only the confirmed primary Admin identity can receive operational access.
CREATE OR REPLACE FUNCTION private.is_admin_or_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles AS ur
    JOIN auth.users AS au ON au.id = ur.user_id
    WHERE ur.user_id = (SELECT auth.uid())
      AND ur.role = 'admin'::public.user_role_enum
      AND pg_catalog.lower(au.email) = 'dairybuy@gmail.com'
      AND au.email_confirmed_at IS NOT NULL
  );
$function$;

-- Owner is a legacy enum value only; it no longer grants a second privileged login.
CREATE OR REPLACE FUNCTION private.is_owner()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT false;
$function$;

-- Recursively redact common credential/secret fields before audit data is stored.
CREATE OR REPLACE FUNCTION private.redact_audit_payload(p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF p_payload IS NULL THEN
    RETURN NULL;
  END IF;

  CASE pg_catalog.jsonb_typeof(p_payload)
    WHEN 'object' THEN
      SELECT COALESCE(
        pg_catalog.jsonb_object_agg(
          entry.key,
          CASE
            WHEN entry.key ~* '(password|token|secret|authorization|cookie|api[_-]?key|private[_-]?key|access[_-]?key|service[_-]?role|credential|otp|jwt|bearer)'
              THEN '"[REDACTED]"'::jsonb
            ELSE private.redact_audit_payload(entry.value)
          END
        ),
        '{}'::jsonb
      )
      INTO v_result
      FROM pg_catalog.jsonb_each(p_payload) AS entry(key, value);
      RETURN v_result;
    WHEN 'array' THEN
      SELECT COALESCE(
        pg_catalog.jsonb_agg(private.redact_audit_payload(entry.value)),
        '[]'::jsonb
      )
      INTO v_result
      FROM pg_catalog.jsonb_array_elements(p_payload) AS entry(value);
      RETURN v_result;
    ELSE
      RETURN p_payload;
  END CASE;
END;
$function$;

CREATE OR REPLACE FUNCTION private.write_admin_audit_log(
  p_action text,
  p_table_name text,
  p_record_id text DEFAULT NULL,
  p_old_values jsonb DEFAULT NULL,
  p_new_values jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_audit_id uuid;
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required'
      USING ERRCODE = '42501';
  END IF;

  IF p_action IS NULL OR p_action !~ '^[a-z][a-z0-9_.:-]{1,79}$' THEN
    RAISE EXCEPTION 'Invalid audit action'
      USING ERRCODE = '22023';
  END IF;

  IF p_table_name IS NULL OR p_table_name !~ '^[a-z][a-z0-9_]{0,62}$' THEN
    RAISE EXCEPTION 'Invalid audit table name'
      USING ERRCODE = '22023';
  END IF;

  IF p_record_id IS NOT NULL AND pg_catalog.char_length(p_record_id) > 100 THEN
    RAISE EXCEPTION 'Audit record identifier is too long'
      USING ERRCODE = '22023';
  END IF;

  IF (p_old_values IS NOT NULL AND pg_catalog.jsonb_typeof(p_old_values) <> 'object')
     OR (p_new_values IS NOT NULL AND pg_catalog.jsonb_typeof(p_new_values) <> 'object') THEN
    RAISE EXCEPTION 'Audit snapshots must be JSON objects'
      USING ERRCODE = '22023';
  END IF;

  IF COALESCE(pg_catalog.pg_column_size(p_old_values), 0) > 16384
     OR COALESCE(pg_catalog.pg_column_size(p_new_values), 0) > 16384 THEN
    RAISE EXCEPTION 'Audit snapshot exceeds the 16 KB limit'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.audit_logs (
    user_id, action, table_name, record_id, old_values, new_values
  )
  VALUES (
    v_actor,
    p_action,
    p_table_name,
    p_record_id,
    private.redact_audit_payload(p_old_values),
    private.redact_audit_payload(p_new_values)
  )
  RETURNING id INTO v_audit_id;

  RETURN v_audit_id;
END;
$function$;

-- PostgREST entry point is SECURITY INVOKER. The private implementation
-- independently validates auth.uid() and performs the privileged audit insert.
CREATE OR REPLACE FUNCTION public.write_admin_audit_log(
  p_action text,
  p_table_name text,
  p_record_id text DEFAULT NULL,
  p_old_values jsonb DEFAULT NULL,
  p_new_values jsonb DEFAULT NULL
)
RETURNS uuid
LANGUAGE sql
SECURITY INVOKER
SET search_path = ''
AS $function$
  SELECT private.write_admin_audit_log(
    p_action, p_table_name, p_record_id, p_old_values, p_new_values
  );
$function$;

REVOKE ALL ON FUNCTION private.redact_audit_payload(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.write_admin_audit_log(text, text, text, jsonb, jsonb)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.write_admin_audit_log(text, text, text, jsonb, jsonb)
  TO authenticated;

REVOKE ALL ON FUNCTION public.write_admin_audit_log(text, text, text, jsonb, jsonb)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.write_admin_audit_log(text, text, text, jsonb, jsonb)
  TO authenticated;

COMMENT ON FUNCTION public.write_admin_audit_log(text, text, text, jsonb, jsonb) IS
  'Authenticated entry point for primary-Admin audit events. Actor is always auth.uid(); credential-like keys are redacted before persistence.';

COMMIT;
