BEGIN;

-- Additive snapshot columns. Existing subscriptions retain zero-fee legacy snapshots.
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS delivery_fee_paise integer NOT NULL DEFAULT 0;
ALTER TABLE public.subscription_items
  ADD COLUMN IF NOT EXISTS delivery_fee_per_delivery_paise integer NOT NULL DEFAULT 0;
ALTER TABLE public.subscription_deliveries
  ADD COLUMN IF NOT EXISTS delivery_fee_paise integer NOT NULL DEFAULT 0;

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS chk_subscription_price_snapshot;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT chk_subscription_price_snapshot CHECK (
    subtotal_paise >= 0 AND delivery_fee_paise >= 0 AND discount_paise >= 0
    AND discount_paise <= subtotal_paise
    AND total_paise = subtotal_paise + delivery_fee_paise - discount_paise
  );

ALTER TABLE public.subscription_deliveries
  DROP CONSTRAINT IF EXISTS chk_subscription_delivery_daily_totals;
ALTER TABLE public.subscription_deliveries
  ADD CONSTRAINT chk_subscription_delivery_daily_totals CHECK (
    subtotal_paise IS NULL AND total_paise IS NULL
    OR (subtotal_paise IS NOT NULL AND total_paise IS NOT NULL
      AND subtotal_paise >= 0 AND delivery_fee_paise >= 0
      AND discount_paise >= 0 AND discount_paise <= subtotal_paise
      AND total_paise = subtotal_paise + delivery_fee_paise - discount_paise)
  );

ALTER TABLE public.subscription_items
  DROP CONSTRAINT IF EXISTS chk_subscription_item_delivery_fee;
ALTER TABLE public.subscription_items
  ADD CONSTRAINT chk_subscription_item_delivery_fee
  CHECK (delivery_fee_per_delivery_paise >= 0);

COMMENT ON COLUMN public.subscriptions.delivery_fee_paise IS
  'Frozen order-level delivery fees for the complete subscription plan, before discount.';
COMMENT ON COLUMN public.subscription_items.price_per_delivery_paise IS
  'Frozen product-only amount per delivery, excluding the order-level delivery fee.';
COMMENT ON COLUMN public.subscription_items.delivery_fee_per_delivery_paise IS
  'Frozen line fee candidate per delivery; the maximum candidate is charged once per delivery.';
COMMENT ON COLUMN public.subscription_deliveries.delivery_fee_paise IS
  'Frozen order-level delivery fee for this generated delivery.';

DO $migration$
DECLARE
  v_def text;
  v_old text;
  v_new text;
BEGIN
  -- Quote RPC: product-only item prices plus maximum delivery fee per delivery.
  SELECT pg_catalog.pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::regprocedure
  ) INTO v_def;

  v_old := '  v_price integer;' || chr(10) ||
           '  v_daily_line bigint;' || chr(10) ||
           '  v_line_total bigint;' || chr(10) ||
           '  v_subtotal bigint := 0;';
  v_new := '  v_price integer;' || chr(10) ||
           '  v_line_fee integer;' || chr(10) ||
           '  v_delivery_fee bigint := 0;' || chr(10) ||
           '  v_daily_line bigint;' || chr(10) ||
           '  v_line_total bigint;' || chr(10) ||
           '  v_subtotal bigint := 0;';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Quote declaration anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '    IF v_line.quantity_litres=0.5 THEN' || chr(10) ||
           '      v_price:=v_half_total;' || chr(10) ||
           '    ELSE' || chr(10) ||
           '      v_price:=(pg_catalog.floor(v_line.quantity_litres)::integer*v_one_base)' || chr(10) ||
           '        + CASE WHEN v_line.quantity_litres-pg_catalog.floor(v_line.quantity_litres)=0.5' || chr(10) ||
           '          THEN v_half_base ELSE 0 END + v_one_fee;' || chr(10) ||
           '    END IF;';
  v_new := '    IF v_line.quantity_litres=0.5 THEN' || chr(10) ||
           '      v_price:=v_half_base;' || chr(10) ||
           '      v_line_fee:=v_half_fee;' || chr(10) ||
           '    ELSE' || chr(10) ||
           '      v_price:=(pg_catalog.floor(v_line.quantity_litres)::integer*v_one_base)' || chr(10) ||
           '        + CASE WHEN v_line.quantity_litres-pg_catalog.floor(v_line.quantity_litres)=0.5' || chr(10) ||
           '          THEN v_half_base ELSE 0 END;' || chr(10) ||
           '      v_line_fee:=v_one_fee;' || chr(10) ||
           '    END IF;';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Quote price split anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '    v_daily_line:=v_price::bigint*v_line.quantity;' || chr(10) ||
           '    v_line_total:=v_daily_line*v_days;' || chr(10) ||
           '    v_subtotal:=v_subtotal+v_line_total;';
  v_new := '    IF v_price<=0 OR v_line_fee<0 OR v_price::bigint*v_line.quantity>2147483647 THEN' || chr(10) ||
           '      RAISE EXCEPTION ''Calculated subscription product price is invalid'' USING ERRCODE=''23514'';' || chr(10) ||
           '    END IF;' || chr(10) ||
           '    v_daily_line:=v_price::bigint*v_line.quantity;' || chr(10) ||
           '    v_line_total:=v_daily_line*v_days;' || chr(10) ||
           '    v_subtotal:=v_subtotal+v_line_total;' || chr(10) ||
           '    v_delivery_fee:=greatest(v_delivery_fee,v_line_fee);';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Quote line total anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '      ''price_per_delivery_paise'',v_price,''line_total_paise'',v_line_total,';
  v_new := '      ''price_per_delivery_paise'',v_price,''delivery_fee_per_delivery_paise'',v_line_fee,' ||
           '''line_total_paise'',v_line_total,';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Quote JSON item anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '  IF p_plan_type=''30_day'' THEN v_discount:=6000; END IF;' || chr(10) ||
           '  IF v_discount>v_subtotal THEN' || chr(10) ||
           '    RAISE EXCEPTION ''Subscription discount exceeds basket subtotal'' USING ERRCODE=''23514'';' || chr(10) ||
           '  END IF;' || chr(10) ||
           '  v_total:=v_subtotal-v_discount;';
  v_new := '  v_delivery_fee:=v_delivery_fee*v_days;' || chr(10) ||
           '  IF v_subtotal>2147483647 OR v_delivery_fee>2147483647 OR v_subtotal+v_delivery_fee>2147483647 THEN' || chr(10) ||
           '    RAISE EXCEPTION ''Subscription total exceeds supported limit'' USING ERRCODE=''22003'';' || chr(10) ||
           '  END IF;' || chr(10) ||
           '  IF p_plan_type=''30_day'' THEN v_discount:=6000; END IF;' || chr(10) ||
           '  IF v_discount>v_subtotal THEN' || chr(10) ||
           '    RAISE EXCEPTION ''Subscription discount exceeds basket subtotal'' USING ERRCODE=''23514'';' || chr(10) ||
           '  END IF;' || chr(10) ||
           '  v_total:=v_subtotal+v_delivery_fee-v_discount;';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Quote plan total anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '    ''delivery_slot_id'',v_slot.id,''subtotal_paise'',v_subtotal,' || chr(10) ||
           '    ''discount_paise'',v_discount,''total_paise'',v_total,';
  v_new := '    ''delivery_slot_id'',v_slot.id,''subtotal_paise'',v_subtotal,' || chr(10) ||
           '    ''delivery_fee_paise'',v_delivery_fee,''discount_paise'',v_discount,''total_paise'',v_total,';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Quote response anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  EXECUTE v_def;

  -- Checkout: persist the quote's fee snapshot on the subscription and each item.
  SELECT pg_catalog.pg_get_functiondef(
    'private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)'::regprocedure
  ) INTO v_def;
  v_old := '    subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,' || chr(10) ||
           '    payment_verified_at,cod_activated_at,address_snapshot,delivery_slot_snapshot';
  v_new := '    subtotal_paise,delivery_fee_paise,discount_paise,total_paise,duration_days,idempotency_key,' || chr(10) ||
           '    payment_verified_at,cod_activated_at,address_snapshot,delivery_slot_snapshot';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Checkout subscription insert columns anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  v_old := '    (v_quote->>''subtotal_paise'')::integer,(v_quote->>''discount_paise'')::integer,' || chr(10) ||
           '    (v_quote->>''total_paise'')::integer,(v_quote->>''duration_days'')::integer,p_idempotency_key,';
  v_new := '    (v_quote->>''subtotal_paise'')::integer,(v_quote->>''delivery_fee_paise'')::integer,' ||
           '(v_quote->>''discount_paise'')::integer,' || chr(10) ||
           '    (v_quote->>''total_paise'')::integer,(v_quote->>''duration_days'')::integer,p_idempotency_key,';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Checkout subscription insert values anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '      price_per_delivery_paise,product_name_snapshot,variant_name_snapshot,' || chr(10) ||
           '      vendor_name_snapshot,line_total_paise';
  v_new := '      price_per_delivery_paise,delivery_fee_per_delivery_paise,product_name_snapshot,variant_name_snapshot,' ||
           chr(10) || '      vendor_name_snapshot,line_total_paise';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Checkout item insert columns anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  v_old := '      (v_item->>''quantity_litres'')::numeric,(v_item->>''price_per_delivery_paise'')::integer,' || chr(10) ||
           '      v_item->>''product_name_snapshot'',v_item->>''variant_name_snapshot'',';
  v_new := '      (v_item->>''quantity_litres'')::numeric,(v_item->>''price_per_delivery_paise'')::integer,' ||
           '(v_item->>''delivery_fee_per_delivery_paise'')::integer,' || chr(10) ||
           '      v_item->>''product_name_snapshot'',v_item->>''variant_name_snapshot'',';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Checkout item insert values anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  EXECUTE v_def;

  -- Delivery generator: read immutable snapshots and create one fee-bearing order per day.
  SELECT pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::regprocedure
  ) INTO v_def;
  v_old := '  v_subtotal bigint;' || chr(10) ||
           '  v_discount integer;';
  v_new := '  v_subtotal bigint;' || chr(10) ||
           '  v_delivery_fee bigint;' || chr(10) ||
           '  v_discount integer;';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator declaration anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '    SELECT COALESCE(SUM(si.price_per_delivery_paise::bigint*si.quantity),0)' || chr(10) ||
           '      INTO v_subtotal' || chr(10) ||
           '    FROM public.subscription_items si WHERE si.subscription_id=v_sub.id;';
  v_new := '    SELECT COALESCE(SUM(si.price_per_delivery_paise::bigint*si.quantity),0),' || chr(10) ||
           '      COALESCE(MAX(si.delivery_fee_per_delivery_paise),0)' || chr(10) ||
           '      INTO v_subtotal,v_delivery_fee' || chr(10) ||
           '    FROM public.subscription_items si WHERE si.subscription_id=v_sub.id;';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator daily snapshot pricing anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '    v_total:=v_subtotal-v_discount;';
  v_new := '    v_total:=v_subtotal+v_delivery_fee-v_discount;';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator daily total anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '        subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,discount_paise,total_paise,delivery_notes' || chr(10) ||
           '      ) VALUES(v_sub.id,p_delivery_date,v_sub.delivery_slot_id,''skipped'',' || chr(10) ||
           '        v_subtotal::integer,v_discount,v_total::integer,''Customer skipped this delivery'')';
  v_new := '        subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,delivery_fee_paise,discount_paise,total_paise,delivery_notes' || chr(10) ||
           '      ) VALUES(v_sub.id,p_delivery_date,v_sub.delivery_slot_id,''skipped'',' || chr(10) ||
           '        v_subtotal::integer,v_delivery_fee::integer,v_discount,v_total::integer,''Customer skipped this delivery'')';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator skipped delivery insert anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '      subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,discount_paise,total_paise' || chr(10) ||
           '    )' || chr(10) ||
           '    VALUES(v_sub.id,p_delivery_date,v_sub.delivery_slot_id,''scheduled'',' || chr(10) ||
           '      v_subtotal::integer,v_discount,v_total::integer)';
  v_new := '      subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,delivery_fee_paise,discount_paise,total_paise' || chr(10) ||
           '    )' || chr(10) ||
           '    VALUES(v_sub.id,p_delivery_date,v_sub.delivery_slot_id,''scheduled'',' || chr(10) ||
           '      v_subtotal::integer,v_delivery_fee::integer,v_discount,v_total::integer)';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator scheduled delivery insert anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  v_old := '      subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,' || chr(10) ||
           '      delivery_date,subscription_id,subscription_delivery_id,subscription_discount_paise' || chr(10) ||
           '    ) VALUES(' || chr(10) ||
           '      v_sub.customer_id,v_sub.customer_address_id,v_sub.service_area_id,v_sub.delivery_slot_id,' || chr(10) ||
           '      ''subscription'',''pending_confirmation'',v_subtotal::integer,0,v_total::integer,';
  v_new := '      subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,' || chr(10) ||
           '      delivery_date,subscription_id,subscription_delivery_id,subscription_discount_paise' || chr(10) ||
           '    ) VALUES(' || chr(10) ||
           '      v_sub.customer_id,v_sub.customer_address_id,v_sub.service_area_id,v_sub.delivery_slot_id,' || chr(10) ||
           '      ''subscription'',''pending_confirmation'',v_subtotal::integer,v_delivery_fee::integer,v_total::integer,';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator order fee anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);

  -- Keep order-item row snapshots consistent with the order-level fee and existing constraint.
  v_old := '      SELECT si.*,pv.variant_name,p.name AS product_name,pv.brand,pv.pack_size';
  v_new := '      SELECT si.*,pv.variant_name,p.name AS product_name,pv.brand,pv.pack_size,' ||
           'pg_catalog.row_number() OVER (ORDER BY si.id) AS snapshot_seq';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator order-item query anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  v_old := '      v_line_total:=v_item.price_per_delivery_paise::bigint*v_item.quantity;' || chr(10) ||
           '      INSERT INTO public.order_items(' || chr(10) ||
           '        order_id,product_variant_id,vendor_id,milk_type,quantity,unit_price_paise,total_price_paise,';
  v_new := '      v_line_total:=v_item.price_per_delivery_paise::bigint*v_item.quantity' ||
           ' + CASE WHEN v_item.snapshot_seq=1 THEN v_delivery_fee ELSE 0 END;' || chr(10) ||
           '      INSERT INTO public.order_items(' || chr(10) ||
           '        order_id,product_variant_id,vendor_id,milk_type,quantity,unit_price_paise,delivery_fee_paise,total_price_paise,';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator item total/columns anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  v_old := '        v_item.price_per_delivery_paise,v_line_total::integer,v_item.quantity_litres,';
  v_new := '        v_item.price_per_delivery_paise,CASE WHEN v_item.snapshot_seq=1 THEN v_delivery_fee::integer ELSE 0 END,' ||
           'v_line_total::integer,v_item.quantity_litres,';
  IF pg_catalog.strpos(v_def,v_old)=0 THEN RAISE EXCEPTION 'Generator item fee values anchor missing'; END IF;
  v_def:=pg_catalog.replace(v_def,v_old,v_new);
  EXECUTE v_def;
END;
$migration$;

COMMIT;