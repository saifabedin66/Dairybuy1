-- Batch 4 (D2): enforce the final discount invariant at transaction end.
-- The statement-level CHECK must still permit a new prepaid checkout row
-- (discount 8000 while billing_model is the legacy default) because the
-- trusted subscription.cod.activated audit trigger flips billing_model to
-- prepaid_package_cod later in the same transaction. This deferred
-- constraint trigger therefore validates the committed state: legacy 30-day
-- rows must end at 6000, prepaid 30-day rows must end at 8000. Direct
-- inserts that bypass the activation flow can no longer persist 8000 on a
-- legacy row.
BEGIN;

CREATE OR REPLACE FUNCTION private.enforce_subscription_discount_final_state()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
BEGIN
  SELECT s.* INTO v_sub FROM public.subscriptions AS s WHERE s.id = NEW.id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  IF v_sub.plan_type = '30_day' AND v_sub.subtotal_paise <> 0 THEN
    IF v_sub.billing_model = 'legacy_per_delivery' AND v_sub.discount_paise <> 6000 THEN
      RAISE EXCEPTION 'Legacy 30-day subscriptions must retain the historical 6000 paise discount'
        USING ERRCODE = '23514';
    END IF;
    IF v_sub.billing_model = 'prepaid_package_cod' AND v_sub.discount_paise <> 8000 THEN
      RAISE EXCEPTION 'Prepaid 30-day subscriptions must retain the 8000 paise package discount'
        USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NULL;
END;
$function$;

REVOKE ALL ON FUNCTION private.enforce_subscription_discount_final_state()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER IF EXISTS trg_subscription_discount_final_state ON public.subscriptions;
CREATE CONSTRAINT TRIGGER trg_subscription_discount_final_state
  AFTER INSERT OR UPDATE OF billing_model, discount_paise, plan_type, subtotal_paise
  ON public.subscriptions
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION private.enforce_subscription_discount_final_state();

COMMIT;
