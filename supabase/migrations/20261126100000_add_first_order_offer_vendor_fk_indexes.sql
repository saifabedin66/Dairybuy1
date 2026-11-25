-- Add covering indexes for the first-order offer vendor foreign keys.
-- Applied and verified on Dairybuy-dev and Dairybuy-production on 2026-11-26.
-- Additive and idempotent; preserves all customer data and existing indexes.
BEGIN;
CREATE INDEX IF NOT EXISTS idx_first_order_milk_offer_claims_vendor_id
  ON public.first_order_milk_offer_claims (vendor_id);
CREATE INDEX IF NOT EXISTS idx_first_order_milk_offer_selections_vendor_id
  ON public.first_order_milk_offer_selections (vendor_id);
COMMIT;
