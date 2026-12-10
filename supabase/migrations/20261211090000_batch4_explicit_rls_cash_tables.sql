-- Batch 4 (D1): enable RLS explicitly on backend-only COD cash tables.
-- These tables were created without an explicit ENABLE statement and relied
-- on the ensure_rls event trigger plus full privilege revokes. Enabling RLS
-- explicitly (with no policies) preserves deny-by-default access for API
-- roles while making the invariant independent of the event trigger.
-- SECURITY DEFINER operational RPCs run as the table owner and are unaffected.
BEGIN;

ALTER TABLE public.delivery_assignment_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cod_collection_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_cash_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_cash_handover_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_cash_handover_adjustments ENABLE ROW LEVEL SECURITY;

COMMIT;
