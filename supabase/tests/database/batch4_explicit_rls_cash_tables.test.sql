-- Batch 4 (D1): backend-only COD cash tables have explicit RLS enabled.
BEGIN;
SELECT extensions.plan(10);

SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_assignment_orders'::regclass),
  'delivery_assignment_orders has RLS enabled'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.cod_collection_adjustments'::regclass),
  'cod_collection_adjustments has RLS enabled'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_cash_handovers'::regclass),
  'delivery_cash_handovers has RLS enabled'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_cash_handover_items'::regclass),
  'delivery_cash_handover_items has RLS enabled'
);
SELECT extensions.ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_cash_handover_adjustments'::regclass),
  'delivery_cash_handover_adjustments has RLS enabled'
);

SELECT extensions.ok(
  NOT has_table_privilege('anon','public.delivery_assignment_orders','SELECT')
  AND NOT has_table_privilege('authenticated','public.delivery_assignment_orders','SELECT'),
  'delivery_assignment_orders grants no direct anon/authenticated read'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.cod_collection_adjustments','SELECT')
  AND NOT has_table_privilege('authenticated','public.cod_collection_adjustments','SELECT'),
  'cod_collection_adjustments grants no direct anon/authenticated read'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.delivery_cash_handovers','SELECT')
  AND NOT has_table_privilege('authenticated','public.delivery_cash_handovers','SELECT'),
  'delivery_cash_handovers grants no direct anon/authenticated read'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.delivery_cash_handover_items','SELECT')
  AND NOT has_table_privilege('authenticated','public.delivery_cash_handover_items','SELECT'),
  'delivery_cash_handover_items grants no direct anon/authenticated read'
);
SELECT extensions.ok(
  NOT has_table_privilege('anon','public.delivery_cash_handover_adjustments','SELECT')
  AND NOT has_table_privilege('authenticated','public.delivery_cash_handover_adjustments','SELECT'),
  'delivery_cash_handover_adjustments grants no direct anon/authenticated read'
);

SELECT * FROM extensions.finish();
ROLLBACK;
