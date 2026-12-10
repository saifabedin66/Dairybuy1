-- Batch 4 (W2): forbid internally inconsistent payment gateway/method pairs.
-- COD and wallet settlements must agree with their declared method on both
-- one-time orders and subscription payments. Other gateways (for example a
-- legacy online capture) keep their existing method values; this check only
-- rejects cod/wallet mismatches such as gateway='cod' with method='upi'.
BEGIN;

ALTER TABLE public.payments
  DROP CONSTRAINT IF EXISTS chk_payment_gateway_method_consistent;

ALTER TABLE public.payments
  ADD CONSTRAINT chk_payment_gateway_method_consistent
  CHECK (
    NOT (gateway = 'cod' AND method <> 'cod')
    AND NOT (method = 'cod' AND gateway <> 'cod')
    AND NOT (gateway = 'wallet' AND method <> 'wallet')
    AND NOT (method = 'wallet' AND gateway <> 'wallet')
  );

COMMENT ON CONSTRAINT chk_payment_gateway_method_consistent ON public.payments IS
  'COD and wallet payments must declare the matching method; other gateways retain their captured method values.';

COMMIT;
