-- P4.3: enforce physical SKU eligibility and bounded adjustment quantities
-- inside the guarded database implementation. Historical migrations stay immutable.
DO $migration$
DECLARE
  v_definition text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)'::regprocedure
  ) INTO v_definition;

  IF v_definition NOT LIKE '%private.is_admin_or_owner()%'
     OR v_definition NOT LIKE '%pg_advisory_xact_lock%'
     OR v_definition NOT LIKE '%FOR UPDATE%'
     OR v_definition NOT LIKE '%v_new_available<v_inventory.reserved_stock%'
     OR v_definition NOT LIKE '%request_fingerprint%'
     OR v_definition NOT LIKE '%inventory-adjustment:%'
     OR v_definition NOT LIKE '%INSERT INTO public.inventory_movements%' THEN
    RAISE EXCEPTION 'P4.3 migration anchor mismatch: adjustment implementation has drifted';
  END IF;
END;
$migration$;

CREATE OR REPLACE FUNCTION private.adjust_inventory_stock(
  p_inventory_id uuid,
  p_adjustment_type text,
  p_quantity integer,
  p_reason text,
  p_evidence_reference text,
  p_idempotency_key uuid
)
RETURNS TABLE(
  adjustment_id uuid,
  adjustment_number text,
  inventory_id uuid,
  adjustment_type text,
  quantity_delta integer,
  available_stock integer,
  reserved_stock integer,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_existing public.inventory_stock_adjustments%ROWTYPE;
  v_inventory public.inventory%ROWTYPE;
  v_adjustment_id uuid;
  v_adjustment_number text;
  v_delta integer;
  v_new_available integer;
  v_fingerprint text;
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only owner/admin can adjust inventory stock' USING ERRCODE='42501';
  END IF;
  IF p_inventory_id IS NULL OR p_idempotency_key IS NULL
     OR p_adjustment_type IS NULL OR p_adjustment_type NOT IN ('spoilage','damage','stocktake_adjustment')
     OR p_quantity IS NULL OR p_quantity=0
     OR p_quantity>1000000 OR p_quantity < -1000000
     OR p_reason IS NULL OR pg_catalog.length(pg_catalog.btrim(p_reason))<5
     OR pg_catalog.length(p_reason)>500
     OR (p_evidence_reference IS NOT NULL AND pg_catalog.length(p_evidence_reference)>200) THEN
    RAISE EXCEPTION 'Valid inventory, adjustment type, bounded non-zero quantity, reason and idempotency key are required' USING ERRCODE='22023';
  END IF;
  IF p_adjustment_type IN ('spoilage','damage') AND p_quantity<0 THEN
    RAISE EXCEPTION 'Spoilage and damage quantities must be entered as positive units' USING ERRCODE='22023';
  END IF;
  v_delta:=CASE WHEN p_adjustment_type IN ('spoilage','damage') THEN -p_quantity ELSE p_quantity END;
  v_fingerprint:=pg_catalog.md5(pg_catalog.concat_ws('|',p_inventory_id::text,p_adjustment_type,
    p_quantity::text,pg_catalog.btrim(p_reason),COALESCE(p_evidence_reference,'')));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'inventory-adjustment:'||v_actor::text||':'||p_idempotency_key::text,0));

  SELECT a.* INTO v_existing FROM public.inventory_stock_adjustments a
  WHERE a.adjusted_by=v_actor AND a.idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF v_existing.request_fingerprint<>v_fingerprint THEN
      RAISE EXCEPTION 'Adjustment idempotency key was already used with different details' USING ERRCODE='23505';
    END IF;
    SELECT i.* INTO v_inventory FROM public.inventory i WHERE i.id=v_existing.inventory_id;
    RETURN QUERY SELECT v_existing.id,v_existing.adjustment_number,v_existing.inventory_id,
      v_existing.adjustment_type,v_existing.quantity_delta,v_inventory.available_stock,
      v_inventory.reserved_stock,true;
    RETURN;
  END IF;

  SELECT i.* INTO v_inventory FROM public.inventory i WHERE i.id=p_inventory_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inventory row not found' USING ERRCODE='P0002'; END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.product_variants pv
    JOIN public.products p ON p.id=pv.product_id
    WHERE pv.id=v_inventory.product_variant_id
      AND pv.is_orderable IS TRUE
      AND p.is_active IS TRUE
      AND p.product_type::text='grocery_dairy'
  ) THEN
    RAISE EXCEPTION 'Only active, orderable grocery dairy products have physical stock' USING ERRCODE='23514';
  END IF;

  v_new_available:=v_inventory.available_stock+v_delta;
  IF v_new_available<0 OR v_new_available<v_inventory.reserved_stock THEN
    RAISE EXCEPTION 'Adjustment would consume reserved stock or make on-hand stock negative' USING ERRCODE='23514';
  END IF;

  v_adjustment_number:='DBY-ADJ-'||pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD')
    ||'-'||pg_catalog.lpad(pg_catalog.nextval('public.inventory_stock_adjustment_number_seq')::text,6,'0');
  INSERT INTO public.inventory_stock_adjustments(
    adjustment_number,inventory_id,adjustment_type,quantity_delta,reason,evidence_reference,
    adjusted_by,idempotency_key,request_fingerprint
  ) VALUES (
    v_adjustment_number,p_inventory_id,p_adjustment_type,v_delta,pg_catalog.btrim(p_reason),
    NULLIF(pg_catalog.btrim(p_evidence_reference),''),v_actor,p_idempotency_key,v_fingerprint
  ) RETURNING id INTO v_adjustment_id;

  UPDATE public.inventory SET available_stock=v_new_available,updated_at=pg_catalog.now()
  WHERE id=p_inventory_id;

  INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
  VALUES(p_inventory_id,v_delta,p_adjustment_type,v_adjustment_id::text,
    'Adjustment '||v_adjustment_number||'; '||pg_catalog.btrim(p_reason),v_actor);

  RETURN QUERY SELECT v_adjustment_id,v_adjustment_number,p_inventory_id,p_adjustment_type,
    v_delta,v_new_available,v_inventory.reserved_stock,false;
END;
$function$;
