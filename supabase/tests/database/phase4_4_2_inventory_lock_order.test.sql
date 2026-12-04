-- P4.1: subscription products are milk-only and centrally supplied.
-- Do not reserve them against the physical non-milk inventory ledger.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_declarations text := E'  v_req record;\n  v_inventory public.inventory%ROWTYPE;\n';
  v_marker text := '    -- Reserve each selected SKU pack count in deterministic variant order.';
  v_after text := '    UPDATE public.subscription_deliveries SET order_id=v_order_id';
  v_start integer;
  v_end integer;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::pg_catalog.regprocedure
  ) INTO v_definition;

  IF pg_catalog.strpos(v_definition, v_declarations) = 0 THEN
    RAISE EXCEPTION 'P4.1 subscription inventory declaration anchor not found; migration aborted';
  END IF;
  v_definition := pg_catalog.replace(v_definition, v_declarations, '');

  v_start := pg_catalog.strpos(v_definition, v_marker);
  IF v_start = 0 THEN
    RAISE EXCEPTION 'P4.1 subscription inventory reservation start anchor not found; migration aborted';
  END IF;
  v_end := v_start + pg_catalog.strpos(pg_catalog.substr(v_definition, v_start), v_after) - 1;
  IF v_end = 0 OR v_end <= v_start THEN
    RAISE EXCEPTION 'P4.1 subscription delivery continuation anchor not found; migration aborted';
  END IF;
  IF pg_catalog.strpos(pg_catalog.substr(v_definition, v_start + pg_catalog.length(v_marker)), v_marker) > 0 THEN
    RAISE EXCEPTION 'P4.1 subscription inventory reservation anchor is ambiguous; migration aborted';
  END IF;

  v_definition :=
    pg_catalog.substr(v_definition, 1, v_start - 1)
    || '    -- Milk is centrally supplied by Dairybuy; subscription delivery generation'
    || E'\n    -- creates order snapshots but never reserves physical non-milk inventory.\n\n'
    || pg_catalog.substr(v_definition, v_end);

  IF pg_catalog.strpos(v_definition, 'public.inventory') > 0
     OR pg_catalog.strpos(v_definition, 'public.inventory_movements') > 0 THEN
    RAISE EXCEPTION 'P4.1 subscription generator still references physical inventory; migration aborted';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

COMMENT ON FUNCTION private.generate_subscription_deliveries(date) IS
'Service-role-only subscription delivery generator. Subscriptions contain centrally supplied milk; it creates delivery/order/item snapshots without reserving physical non-milk inventory.';

COMMIT;
