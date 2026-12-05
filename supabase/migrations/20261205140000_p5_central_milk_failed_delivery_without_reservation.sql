-- P5 regression fix: centrally supplied milk has no physical reservation to release.
-- Keep releasing legacy reservations when present; permit a zero-release failure only
-- for a non-empty order whose every line is centrally supplied milk.
BEGIN;

DO $migration$
DECLARE
  v_definition text;
  v_anchor text := '  IF v_released=0 THEN RAISE EXCEPTION ''Subscription inventory reservation is missing'' USING ERRCODE=''23514''; END IF;';
  v_replacement text := E'  IF v_released=0 AND (\\n'
    || E'    NOT EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id=v_order.id)\\n'
    || E'    OR EXISTS (SELECT 1 FROM public.order_items oi WHERE oi.order_id=v_order.id AND oi.milk_type IS NULL)\\n'
    || E'  ) THEN\\n'
    || E'    RAISE EXCEPTION ''Subscription inventory reservation is missing'' USING ERRCODE=''23514'';\\n'
    || E'  END IF;';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.fail_subscription_delivery(uuid,text)'::pg_catalog.regprocedure
  ) INTO v_definition;

  IF pg_catalog.strpos(v_definition,v_anchor)=0
     OR pg_catalog.strpos(
       pg_catalog.substr(v_definition,pg_catalog.strpos(v_definition,v_anchor)+pg_catalog.length(v_anchor)),
       v_anchor
     )>0 THEN
    RAISE EXCEPTION 'P5 central milk failed-delivery anchor was missing or ambiguous; migration aborted';
  END IF;

  v_definition:=pg_catalog.replace(v_definition,v_anchor,v_replacement);
  IF pg_catalog.strpos(v_definition,'oi.milk_type IS NULL')=0
     OR pg_catalog.strpos(v_definition,'v_released=0 AND (')=0 THEN
    RAISE EXCEPTION 'P5 central milk failed-delivery guard was not installed; migration aborted';
  END IF;

  EXECUTE v_definition;
END;
$migration$;

COMMENT ON FUNCTION private.fail_subscription_delivery(uuid,text) IS
'Marks a subscription delivery failed atomically. Releases physical reservations when present; a zero-release failure is allowed only for a non-empty order whose every item is centrally supplied milk. COD collection remains a separate financial event.';

COMMIT;
