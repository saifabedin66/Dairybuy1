-- Production launch guard: subscriptions are COD-only until an online gateway is integrated.
-- Forward-only. Keeps the generic RPC signature for compatibility, but rejects every
-- payment mode except COD before invoking the existing transactional implementation.
BEGIN;

DO $guard$
DECLARE
  v_definition text;
  v_original text := 'IF p_payment_mode IS NULL OR p_payment_mode NOT IN (''prepaid'',''cod'') THEN RAISE EXCEPTION ''Payment mode must be prepaid or cod'' USING ERRCODE=''22023''; END IF;';
  v_restricted text := 'IF p_payment_mode IS DISTINCT FROM ''cod'' THEN RAISE EXCEPTION ''Only cash on delivery is currently available for subscription checkout'' USING ERRCODE=''0A000''; END IF;';
BEGIN
  SELECT pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ) INTO v_definition;

  IF position(v_restricted IN v_definition) > 0 THEN
    RETURN;
  END IF;
  IF position(v_original IN v_definition) = 0 THEN
    RAISE EXCEPTION 'COD-only guard migration blocked: private checkout payment-mode anchor not found';
  END IF;

  v_definition := replace(v_definition, v_original, v_restricted);
  EXECUTE v_definition;
END;
$guard$;

CREATE OR REPLACE FUNCTION public.create_subscription_checkout(
  p_address_id uuid,
  p_delivery_slot_id uuid,
  p_start_date date,
  p_plan_type public.subscription_plan_enum,
  p_items jsonb,
  p_idempotency_key uuid,
  p_payment_mode text,
  p_expected_total_paise integer
)
RETURNS TABLE(
  subscription_id uuid,
  subscription_number varchar,
  payment_id uuid,
  amount_paise integer,
  subscription_status public.subscription_status_enum,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY INVOKER
SET search_path TO ''
AS $function$
BEGIN
  IF p_payment_mode IS DISTINCT FROM 'cod' THEN
    RAISE EXCEPTION 'Only cash on delivery is currently available for subscription checkout'
      USING ERRCODE = '0A000';
  END IF;

  RETURN QUERY
  SELECT *
  FROM private.create_subscription_checkout(
    p_address_id,
    p_delivery_slot_id,
    p_start_date,
    p_plan_type,
    p_items,
    p_idempotency_key,
    'cod',
    p_expected_total_paise
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.create_subscription_checkout(
  uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.create_subscription_checkout(
  uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer
) TO authenticated;

COMMENT ON FUNCTION private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer) IS
  'Internal subscription checkout implementation restricted to COD for the production launch; prepaid is disabled until a verified online payment gateway is integrated.';

COMMENT ON FUNCTION public.create_subscription_checkout(
  uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer
) IS
  'COD-only production launch wrapper. Rejects prepaid and all non-COD modes until a verified online payment gateway is integrated.';

COMMIT;
