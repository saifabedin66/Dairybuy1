-- P4.2: enforce physical SKU eligibility inside the receipt RPC.
-- Abort rather than silently replacing an unexpected receipt implementation.
DO $guard$
BEGIN
  IF to_regprocedure('private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)') IS NULL
     OR pg_catalog.strpos(
       pg_catalog.pg_get_functiondef(
         'private.receive_inventory_stock(character varying,uuid,text,text,jsonb,uuid)'::regprocedure
       ),
       'A receipt contains an unknown product SKU'
     ) = 0 THEN
    RAISE EXCEPTION 'P4.2 migration anchor mismatch: expected the reviewed receipt implementation';
  END IF;
END;
$guard$;

-- Forward-only replacement; preserve existing authorization, replay, locking and ledger semantics.

CREATE OR REPLACE FUNCTION private.receive_inventory_stock(
  p_vendor_id varchar,
  p_service_area_id uuid,
  p_vendor_reference text,
  p_notes text,
  p_items jsonb,
  p_idempotency_key uuid
)
RETURNS TABLE(
  receipt_id uuid,
  receipt_number text,
  total_units integer,
  total_cost_paise bigint,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path=''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_existing public.inventory_receipts%ROWTYPE;
  v_receipt_id uuid;
  v_receipt_number text;
  v_fingerprint text;
  v_total_units integer;
  v_total_cost bigint;
  v_line record;
  v_inventory_id uuid;
  v_item_id uuid;
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Only owner/admin can receive inventory stock' USING ERRCODE='42501';
  END IF;
  IF p_vendor_id IS NULL OR pg_catalog.btrim(p_vendor_id)='' OR p_service_area_id IS NULL
     OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Vendor, service area and idempotency key are required' USING ERRCODE='22023';
  END IF;
  IF p_vendor_reference IS NOT NULL AND pg_catalog.length(p_vendor_reference)>120 THEN
    RAISE EXCEPTION 'Vendor reference must be 120 characters or fewer' USING ERRCODE='22023';
  END IF;
  IF p_notes IS NOT NULL AND pg_catalog.length(p_notes)>500 THEN
    RAISE EXCEPTION 'Receipt notes must be 500 characters or fewer' USING ERRCODE='22023';
  END IF;
  v_fingerprint:=pg_catalog.md5(pg_catalog.concat_ws('|',p_vendor_id,p_service_area_id::text,
    COALESCE(p_vendor_reference,''),COALESCE(p_notes,''),COALESCE(p_items::text,'')));
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    'inventory-receipt:'||v_actor::text||':'||p_idempotency_key::text,0));

  SELECT r.* INTO v_existing FROM public.inventory_receipts r
  WHERE r.received_by=v_actor AND r.idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF v_existing.request_fingerprint<>v_fingerprint THEN
      RAISE EXCEPTION 'Receipt idempotency key was already used with different details' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_existing.receipt_number,v_existing.total_units,v_existing.total_cost_paise,true;
    RETURN;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.vendors v WHERE v.id=p_vendor_id AND v.is_approved=true) THEN
    RAISE EXCEPTION 'Choose an approved inventory vendor' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.service_areas a WHERE a.id=p_service_area_id AND a.is_active=true) THEN
    RAISE EXCEPTION 'Choose an active service area' USING ERRCODE='23514';
  END IF;
  IF p_items IS NULL OR pg_catalog.jsonb_typeof(p_items)<>'array' THEN
    RAISE EXCEPTION 'Receipt items must be a JSON array' USING ERRCODE='22023';
  END IF;
  IF pg_catalog.jsonb_array_length(p_items)<1 OR pg_catalog.jsonb_array_length(p_items)>100 THEN
    RAISE EXCEPTION 'A receipt must contain between 1 and 100 SKU lines' USING ERRCODE='22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM pg_catalog.jsonb_array_elements(p_items) AS e(value)
    WHERE pg_catalog.jsonb_typeof(e.value)<>'object'
      OR pg_catalog.jsonb_typeof(e.value->'product_variant_id')<>'string'
      OR COALESCE(e.value->>'product_variant_id','')=''
      OR pg_catalog.jsonb_typeof(e.value->'quantity')<>'number'
      OR COALESCE(e.value->>'quantity','') !~ '^[1-9][0-9]*$'
      OR pg_catalog.jsonb_typeof(e.value->'unit_cost_paise')<>'number'
      OR COALESCE(e.value->>'unit_cost_paise','') !~ '^(0|[1-9][0-9]*)$'
  ) THEN
    RAISE EXCEPTION 'Each receipt line needs a SKU, positive integer quantity and non-negative integer unit cost in paise' USING ERRCODE='22023';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.jsonb_array_elements(p_items)) <>
     (SELECT count(DISTINCT e.value->>'product_variant_id') FROM pg_catalog.jsonb_array_elements(p_items) AS e(value)) THEN
    RAISE EXCEPTION 'A SKU can appear only once per receipt; combine its quantity' USING ERRCODE='22023';
  END IF;

  DROP TABLE IF EXISTS pg_temp.dby_receipt_lines;
  CREATE TEMP TABLE pg_temp.dby_receipt_lines(
    product_variant_id varchar PRIMARY KEY,
    quantity_received integer NOT NULL,
    unit_cost_paise integer NOT NULL
  ) ON COMMIT DROP;
  INSERT INTO pg_temp.dby_receipt_lines(product_variant_id,quantity_received,unit_cost_paise)
  SELECT e.value->>'product_variant_id',(e.value->>'quantity')::integer,(e.value->>'unit_cost_paise')::integer
  FROM pg_catalog.jsonb_array_elements(p_items) AS e(value);

  IF EXISTS (
    SELECT 1 FROM pg_temp.dby_receipt_lines l
    LEFT JOIN public.product_variants pv ON pv.id=l.product_variant_id
    WHERE pv.id IS NULL
  ) THEN
    RAISE EXCEPTION 'A receipt contains an unknown product SKU' USING ERRCODE='23503';
  END IF;

  -- Physical inventory is restricted to active, orderable grocery_dairy SKUs.
  -- This check is deliberately inside the SECURITY DEFINER RPC so direct RPC
  -- callers cannot bypass the Admin form's product eligibility validation.
  IF EXISTS (
    SELECT 1
    FROM pg_temp.dby_receipt_lines l
    JOIN public.product_variants pv ON pv.id=l.product_variant_id
    JOIN public.products p ON p.id=pv.product_id
    WHERE pv.is_orderable IS NOT TRUE
       OR p.is_active IS NOT TRUE
       OR p.product_type::text <> 'grocery_dairy'
  ) THEN
    RAISE EXCEPTION 'Only active, orderable grocery dairy SKUs can be received into physical inventory'
      USING ERRCODE='23514';
  END IF;

  SELECT COALESCE(pg_catalog.sum(l.quantity_received),0)::integer,
    COALESCE(pg_catalog.sum(l.quantity_received::bigint*l.unit_cost_paise::bigint),0)::bigint
  INTO v_total_units,v_total_cost FROM pg_temp.dby_receipt_lines l;
  IF v_total_cost<0 THEN RAISE EXCEPTION 'Receipt cost is outside the supported range' USING ERRCODE='22003'; END IF;

  v_receipt_number:='DBY-RCV-'||pg_catalog.to_char(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata','YYYYMMDD')
    ||'-'||pg_catalog.lpad(pg_catalog.nextval('public.inventory_receipt_number_seq')::text,6,'0');
  INSERT INTO public.inventory_receipts(
    receipt_number,vendor_id,service_area_id,received_by,vendor_reference,notes,idempotency_key,
    request_fingerprint,total_units,total_cost_paise
  ) VALUES (
    v_receipt_number,p_vendor_id,p_service_area_id,v_actor,NULLIF(pg_catalog.btrim(p_vendor_reference),''),
    NULLIF(pg_catalog.btrim(p_notes),''),p_idempotency_key,v_fingerprint,v_total_units,v_total_cost
  ) RETURNING id INTO v_receipt_id;

  FOR v_line IN SELECT * FROM pg_temp.dby_receipt_lines ORDER BY product_variant_id LOOP
    INSERT INTO public.inventory(product_variant_id,service_area_id,available_stock,reserved_stock)
    VALUES(v_line.product_variant_id,p_service_area_id,0,0)
    ON CONFLICT (product_variant_id,service_area_id) DO NOTHING;

    SELECT i.id INTO v_inventory_id FROM public.inventory i
    WHERE i.product_variant_id=v_line.product_variant_id AND i.service_area_id=p_service_area_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Inventory row could not be created for SKU %',v_line.product_variant_id USING ERRCODE='23514'; END IF;

    UPDATE public.inventory SET available_stock=available_stock+v_line.quantity_received,
      updated_at=pg_catalog.now() WHERE id=v_inventory_id;

    INSERT INTO public.inventory_receipt_items(
      receipt_id,inventory_id,product_variant_id,quantity_received,unit_cost_paise
    ) VALUES (
      v_receipt_id,v_inventory_id,v_line.product_variant_id,v_line.quantity_received,v_line.unit_cost_paise
    ) RETURNING id INTO v_item_id;

    INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
    VALUES(v_inventory_id,v_line.quantity_received,'stock_receipt',v_receipt_id::text,
      'Receipt '||v_receipt_number||'; item '||v_item_id::text,v_actor);
  END LOOP;

  RETURN QUERY SELECT v_receipt_id,v_receipt_number,v_total_units,v_total_cost,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)
  FROM PUBLIC,anon,authenticated,service_role;
