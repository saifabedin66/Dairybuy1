-- D6 (deferred Batch 4 hardening): the direct authenticated UPDATE grant on
-- public.orders is stale. Every order mutation flows through SECURITY DEFINER
-- RPCs, and the last authenticated UPDATE policy was dropped in
-- 20261114040922_phase4_4_5_order_fulfillment_transition.sql, so the grant only
-- widens the attack surface without enabling any supported write path.
--
-- SELECT is intentionally retained: customers read their own order history and
-- staff read orders through RLS-scoped policies.
BEGIN;

REVOKE UPDATE ON TABLE public.orders FROM authenticated;

COMMIT;
