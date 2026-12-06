-- P6.4-D: reconcile the historic 30-day discount constraint with the
-- owner-approved prepaid package discount without invalidating legacy rows.
--
-- Legacy per-delivery subscriptions retain their historical ₹60 discount.
-- New prepaid-package subscriptions use the current ₹80 package discount.
-- The checkout INSERT temporarily retains the legacy default; the trusted
-- subscription.cod.activated audit trigger changes it to prepaid_package_cod
-- in the same transaction, so the constraint must permit the new amount at
-- INSERT while still enforcing ₹80 after the trusted billing-model transition.
BEGIN;

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS chk_subscription_discount_policy;

ALTER TABLE public.subscriptions
  ADD CONSTRAINT chk_subscription_discount_policy
  CHECK (
    (
      plan_type = '30_day'
      AND (
        subtotal_paise = 0
        OR (
          billing_model = 'legacy_per_delivery'
          AND discount_paise IN (6000, 8000)
        )
        OR (
          billing_model = 'prepaid_package_cod'
          AND discount_paise = 8000
        )
      )
    )
    OR (
      plan_type <> '30_day'
      AND discount_paise = 0
    )
  );

COMMENT ON CONSTRAINT chk_subscription_discount_policy ON public.subscriptions IS
  'Legacy 30-day per-delivery subscriptions preserve the historical ₹60 discount; new prepaid_package_cod subscriptions use the owner-approved flat ₹80 package discount. New checkout rows may carry ₹80 while the trusted COD activation trigger transitions the billing model in the same transaction. 7-day and custom plans receive no discount.';

COMMIT;
