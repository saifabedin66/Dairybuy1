-- Batch 4 (D4): primary Admin provisioning must fail loudly, never silently
-- succeed with zero administrators. This replaces ONLY the missing-user
-- branch of private.provision_primary_admin(): the historical RETURN is
-- now an exception. The function is deliberately NOT invoked by this
-- migration: the original P0 migration already invoked it at apply time
-- (when a fresh replay legitimately has no Auth user yet, because Admin
-- provisioning happens after migrations in every environment). Future
-- invocations without the verified dairybuy@gmail.com Auth user — and
-- without any existing privileged identity — now raise instead of
-- returning silently. All other provisioning behavior and privileges are
-- preserved byte-for-byte from 20261203100000.
BEGIN;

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
    RAISE EXCEPTION
      'Primary Admin dairybuy@gmail.com Auth user is missing; refusing to finish provisioning with zero administrators';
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

COMMIT;
