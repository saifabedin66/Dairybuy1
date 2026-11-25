-- Stage B B0.6: explicit dual-mode subscription checkout and delivery generation.
-- Forward-only; preserves the six-argument COD RPC and all existing COD cash workflows.
BEGIN;

DO $guard$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE (s.payment_verified_at IS NOT NULL AND s.cod_activated_at IS NOT NULL)
       OR (s.status IN ('active','paused','completed')
           AND ((s.payment_verified_at IS NOT NULL) = (s.cod_activated_at IS NOT NULL)))
       OR (s.status='pending_payment'
           AND (s.payment_verified_at IS NOT NULL OR s.cod_activated_at IS NOT NULL))
  ) THEN
    RAISE EXCEPTION 'B0.6 migration blocked: subscriptions contain invalid payment activation markers';
  END IF;
END;
$guard$;

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS chk_subscription_active_requires_verified_payment;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT chk_subscription_activation_payment_mode CHECK (
    NOT (payment_verified_at IS NOT NULL AND cod_activated_at IS NOT NULL)
    AND (
      status NOT IN ('active','paused','completed')
      OR ((payment_verified_at IS NOT NULL) <> (cod_activated_at IS NOT NULL))
    )
    AND (
      status <> 'pending_payment'
      OR (payment_verified_at IS NULL AND cod_activated_at IS NULL)
    )
  ) NOT VALID;
ALTER TABLE public.subscriptions
  VALIDATE CONSTRAINT chk_subscription_activation_payment_mode;

CREATE OR REPLACE FUNCTION private.create_subscription_checkout(p_address_id uuid, p_delivery_slot_id uuid, p_start_date date, p_plan_type public.subscription_plan_enum, p_items jsonb, p_idempotency_key uuid, p_payment_mode text, p_expected_total_paise integer)
 RETURNS TABLE(subscription_id uuid, subscription_number character varying, payment_id uuid, amount_paise integer, subscription_status public.subscription_status_enum, was_replayed boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_customer uuid:=auth.uid();
  v_quote jsonb;
  v_subscription uuid;
  v_number varchar;
  v_payment uuid;
  v_existing record;
  v_item jsonb;
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_idempotency_key IS NULL THEN RAISE EXCEPTION 'Idempotency key is required' USING ERRCODE='22023'; END IF;
  IF p_payment_mode IS NULL OR p_payment_mode NOT IN ('prepaid','cod') THEN RAISE EXCEPTION 'Payment mode must be prepaid or cod' USING ERRCODE='22023'; END IF;
  IF p_expected_total_paise IS NULL OR p_expected_total_paise<0 THEN RAISE EXCEPTION 'Expected quoted total is required' USING ERRCODE='22023'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_customer::text||':'||p_idempotency_key::text,0)
  );
  SELECT s.id AS subscription_id,s.subscription_number,p.id AS payment_id,p.amount_paise,s.status,p.gateway
    INTO v_existing
  FROM public.subscriptions s
  JOIN public.payments p ON p.subscription_id=s.id
  WHERE s.customer_id=v_customer AND s.idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF (p_payment_mode='cod' AND v_existing.gateway<>'cod') OR (p_payment_mode='prepaid' AND v_existing.gateway='cod') THEN
      RAISE EXCEPTION 'Idempotency key was already used with a different payment mode' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT v_existing.subscription_id,v_existing.subscription_number,v_existing.payment_id,
      v_existing.amount_paise,v_existing.status,true;
    RETURN;
  END IF;

  v_quote:=private.build_subscription_quote(
    p_address_id,p_delivery_slot_id,p_start_date,p_plan_type,p_items
  );
  IF (v_quote->>'total_paise')::integer <> p_expected_total_paise THEN
    RAISE EXCEPTION 'Subscription quote changed; refresh the quote before checkout' USING ERRCODE='40001';
  END IF;
  INSERT INTO public.subscriptions(
    subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
    plan_type,status,start_date,end_date,next_delivery_date,auto_renew,
    subtotal_paise,discount_paise,total_paise,duration_days,idempotency_key,
    payment_verified_at,cod_activated_at,address_snapshot,delivery_slot_snapshot
  ) VALUES(
    'DBY-SUB-'||pg_catalog.upper(pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-',''),1,12)),
    v_customer,p_address_id,(v_quote->>'service_area_id')::uuid,p_delivery_slot_id,
    p_plan_type,CASE WHEN p_payment_mode='cod' THEN 'active'::public.subscription_status_enum ELSE 'pending_payment'::public.subscription_status_enum END,p_start_date,(v_quote->>'end_date')::date,p_start_date,FALSE,
    (v_quote->>'subtotal_paise')::integer,(v_quote->>'discount_paise')::integer,
    (v_quote->>'total_paise')::integer,(v_quote->>'duration_days')::integer,p_idempotency_key,
    NULL,CASE WHEN p_payment_mode='cod' THEN pg_catalog.now() ELSE NULL END,
    v_quote->'address_snapshot',v_quote->'delivery_slot_snapshot'
  ) RETURNING id,public.subscriptions.subscription_number INTO v_subscription,v_number;

  FOR v_item IN SELECT value FROM pg_catalog.jsonb_array_elements(v_quote->'items')
  LOOP
    INSERT INTO public.subscription_items(
      subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
      price_per_delivery_paise,product_name_snapshot,variant_name_snapshot,
      vendor_name_snapshot,line_total_paise
    ) VALUES(
      v_subscription,v_item->>'product_variant_id',v_item->>'vendor_id',
      (v_item->>'milk_type')::public.milk_type_enum,(v_item->>'quantity')::integer,
      (v_item->>'quantity_litres')::numeric,(v_item->>'price_per_delivery_paise')::integer,
      v_item->>'product_name_snapshot',v_item->>'variant_name_snapshot',
      v_item->>'vendor_name_snapshot',(v_item->>'line_total_paise')::integer
    );
  END LOOP;

  -- Prepaid is a pending intent; COD is an agreement marker. Neither path fabricates capture.
  INSERT INTO public.payments(subscription_id,amount_paise,currency,gateway,status,method)
  VALUES(v_subscription,(v_quote->>'total_paise')::integer,'INR',
    CASE WHEN p_payment_mode='cod' THEN 'cod' ELSE 'pending_online' END,'pending',
    CASE WHEN p_payment_mode='cod' THEN 'cod' ELSE 'online' END)
  RETURNING id INTO v_payment;

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_customer,CASE WHEN p_payment_mode='cod' THEN 'subscription.cod.activated' ELSE 'subscription.payment_intent.created' END,'subscriptions',v_subscription::text,NULL,
    pg_catalog.jsonb_build_object('plan_type',p_plan_type,'duration_days',v_quote->>'duration_days',
      'amount_paise',v_quote->>'total_paise','payment_status','pending','payment_mode',p_payment_mode));
  RETURN QUERY SELECT v_subscription,v_number,v_payment,
    (v_quote->>'total_paise')::integer,CASE WHEN p_payment_mode='cod' THEN 'active'::public.subscription_status_enum ELSE 'pending_payment'::public.subscription_status_enum END,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)
  FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.create_subscription_payment_intent(
  p_address_id uuid,p_delivery_slot_id uuid,p_start_date date,
  p_plan_type public.subscription_plan_enum,p_items jsonb,p_idempotency_key uuid
)
RETURNS TABLE(subscription_id uuid,subscription_number varchar,payment_id uuid,
  amount_paise integer,subscription_status public.subscription_status_enum,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path=''
AS $function$
DECLARE
  v_expected_total_paise integer;
BEGIN
  -- Replays use the stored amount so a later date/price change cannot break idempotency.
  SELECT p.amount_paise INTO v_expected_total_paise
  FROM public.subscriptions s
  JOIN public.payments p ON p.subscription_id=s.id
  WHERE s.customer_id=auth.uid() AND s.idempotency_key=p_idempotency_key
    AND p.gateway='cod';
  IF NOT FOUND THEN
    v_expected_total_paise := (public.quote_subscription(
      p_address_id,p_delivery_slot_id,p_start_date,p_plan_type,p_items
    )->>'total_paise')::integer;
  END IF;
  RETURN QUERY SELECT * FROM private.create_subscription_checkout(
    p_address_id,p_delivery_slot_id,p_start_date,p_plan_type,p_items,
    p_idempotency_key,'cod',v_expected_total_paise
  );
END;
$function$;

REVOKE ALL ON FUNCTION private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION private.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.create_subscription_payment_intent(
  p_address_id uuid,p_delivery_slot_id uuid,p_start_date date,
  p_plan_type public.subscription_plan_enum,p_items jsonb,p_idempotency_key uuid
)
RETURNS TABLE(subscription_id uuid,subscription_number varchar,payment_id uuid,
  amount_paise integer,subscription_status public.subscription_status_enum,was_replayed boolean)
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
AS $function$
  SELECT * FROM private.create_subscription_payment_intent(
    p_address_id,p_delivery_slot_id,p_start_date,p_plan_type,p_items,p_idempotency_key
  );
$function$;
REVOKE ALL ON FUNCTION public.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_subscription_payment_intent(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.create_subscription_checkout(
  p_address_id uuid,p_delivery_slot_id uuid,p_start_date date,
  p_plan_type public.subscription_plan_enum,p_items jsonb,p_idempotency_key uuid,p_payment_mode text,p_expected_total_paise integer
)
RETURNS TABLE(subscription_id uuid,subscription_number varchar,payment_id uuid,
  amount_paise integer,subscription_status public.subscription_status_enum,was_replayed boolean)
LANGUAGE sql VOLATILE SECURITY INVOKER SET search_path=''
AS $function$
  SELECT * FROM private.create_subscription_checkout(
    p_address_id,p_delivery_slot_id,p_start_date,p_plan_type,p_items,p_idempotency_key,p_payment_mode,p_expected_total_paise
  );
$function$;
REVOKE ALL ON FUNCTION public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.generate_subscription_deliveries(p_delivery_date date)
 RETURNS TABLE(generated_count integer, skipped_count integer, replayed_count integer)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
  v_sub public.subscriptions%ROWTYPE;
  v_delivery_id uuid;
  v_order_id uuid;
  v_order_number varchar;
  v_item record;
  v_vendor_id varchar(100);
  v_vendor_name varchar(200);
  v_subtotal bigint;
  v_discount integer;
  v_total bigint;
  v_days_consumed integer;
  v_req record;
  v_inventory public.inventory%ROWTYPE;
  v_line_total bigint;
  v_generated integer:=0;
  v_skipped integer:=0;
  v_replayed integer:=0;
  v_local_date date:=(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_is_cod boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required to generate subscription deliveries'
      USING ERRCODE='42501';
  END IF;
  IF p_delivery_date IS NULL OR p_delivery_date<v_local_date THEN
    RAISE EXCEPTION 'Delivery generation date must be today or a future Kolkata date'
      USING ERRCODE='22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscriptions s
    WHERE s.status='active' AND s.next_delivery_date=p_delivery_date
      AND s.start_date<=p_delivery_date AND s.end_date>=p_delivery_date
      AND NOT (
        (s.payment_verified_at IS NOT NULL AND s.cod_activated_at IS NULL AND EXISTS (
          SELECT 1 FROM public.payments p WHERE p.subscription_id=s.id AND p.order_id IS NULL
            AND p.status='captured' AND p.gateway_payment_id IS NOT NULL
            AND p.method IN ('online','upi','card') AND p.gateway<>'cod'
        ))
        OR
        (s.cod_activated_at IS NOT NULL AND s.payment_verified_at IS NULL AND EXISTS (
          SELECT 1 FROM public.payments p WHERE p.subscription_id=s.id AND p.order_id IS NULL
            AND p.gateway='cod' AND p.method='cod' AND p.status='pending'
        ))
      )
  ) THEN
    RAISE EXCEPTION 'Active subscription has no valid prepaid capture or COD agreement for %',p_delivery_date
      USING ERRCODE='23514';
  END IF;

  FOR v_sub IN
    SELECT s.* FROM public.subscriptions s
    WHERE s.status='active'
      AND ((s.payment_verified_at IS NOT NULL AND s.cod_activated_at IS NULL AND EXISTS (
        SELECT 1 FROM public.payments p WHERE p.subscription_id=s.id AND p.order_id IS NULL AND p.status='captured'
          AND p.gateway_payment_id IS NOT NULL AND p.method IN ('online','upi','card') AND p.gateway<>'cod'
      )) OR (s.cod_activated_at IS NOT NULL AND s.payment_verified_at IS NULL AND EXISTS (
        SELECT 1 FROM public.payments p WHERE p.subscription_id=s.id AND p.order_id IS NULL AND p.gateway='cod'
          AND p.method='cod' AND p.status='pending'
      )))
      AND s.next_delivery_date=p_delivery_date
      AND s.start_date<=p_delivery_date AND s.end_date>=p_delivery_date
    ORDER BY s.id
    FOR UPDATE OF s SKIP LOCKED
  LOOP
    v_is_cod := v_sub.cod_activated_at IS NOT NULL AND v_sub.payment_verified_at IS NULL;
    SELECT COALESCE(SUM(si.price_per_delivery_paise::bigint*si.quantity),0)
      INTO v_subtotal
    FROM public.subscription_items si WHERE si.subscription_id=v_sub.id;
    IF v_subtotal<=0 OR v_subtotal>2147483647 THEN
      RAISE EXCEPTION 'Subscription daily total is invalid for %',v_sub.id USING ERRCODE='23514';
    END IF;
    v_discount:=CASE WHEN v_sub.plan_type='30_day' THEN 200 ELSE 0 END;
    IF v_discount>v_subtotal THEN
      RAISE EXCEPTION 'Daily subscription discount exceeds daily subtotal' USING ERRCODE='23514';
    END IF;
    v_total:=v_subtotal-v_discount;

    IF EXISTS (SELECT 1 FROM public.subscription_skip_records sr
      WHERE sr.subscription_id=v_sub.id AND sr.skip_date=p_delivery_date) THEN
      INSERT INTO public.subscription_deliveries(
        subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,discount_paise,total_paise,delivery_notes
      ) VALUES(v_sub.id,p_delivery_date,v_sub.delivery_slot_id,'skipped',
        v_subtotal::integer,v_discount,v_total::integer,'Customer skipped this delivery')
      ON CONFLICT (subscription_id,delivery_date,delivery_slot_id) DO NOTHING;
      UPDATE public.subscriptions
      SET next_delivery_date=CASE WHEN p_delivery_date>=end_date THEN NULL ELSE p_delivery_date+1 END,
          delivery_generation_last_date=p_delivery_date,updated_at=pg_catalog.now()
      WHERE id=v_sub.id;
      v_skipped:=v_skipped+1;
      SELECT (SELECT count(*) FROM public.subscription_deliveries d
                WHERE d.subscription_id=v_sub.id AND d.status='delivered')
             +(SELECT count(*) FROM public.subscription_skip_records sr
                WHERE sr.subscription_id=v_sub.id)
        INTO v_days_consumed;
      IF v_days_consumed>=COALESCE(v_sub.duration_days,CASE v_sub.plan_type WHEN '7_day' THEN 7 ELSE 30 END) THEN
        UPDATE public.subscriptions SET status='completed',next_delivery_date=NULL,updated_at=pg_catalog.now()
        WHERE id=v_sub.id;
      END IF;
      CONTINUE;
    END IF;

    SELECT d.id,d.order_id INTO v_delivery_id,v_order_id
    FROM public.subscription_deliveries d
    WHERE d.subscription_id=v_sub.id AND d.delivery_date=p_delivery_date
      AND d.delivery_slot_id=v_sub.delivery_slot_id;
    IF FOUND THEN
      v_replayed:=v_replayed+1;
      UPDATE public.subscriptions
      SET next_delivery_date=CASE WHEN p_delivery_date>=end_date THEN NULL ELSE p_delivery_date+1 END,
          delivery_generation_last_date=p_delivery_date,updated_at=pg_catalog.now()
      WHERE id=v_sub.id;
      CONTINUE;
    END IF;

    INSERT INTO public.subscription_deliveries(
      subscription_id,delivery_date,delivery_slot_id,status,subtotal_paise,discount_paise,total_paise
    )
    VALUES(v_sub.id,p_delivery_date,v_sub.delivery_slot_id,'scheduled',
      v_subtotal::integer,v_discount,v_total::integer)
    ON CONFLICT (subscription_id,delivery_date,delivery_slot_id) DO NOTHING
    RETURNING id INTO v_delivery_id;
    IF v_delivery_id IS NULL THEN
      v_replayed:=v_replayed+1;
      CONTINUE;
    END IF;

    INSERT INTO public.orders(
      customer_id,customer_address_id,service_area_id,delivery_slot_id,order_type,status,
      subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,
      delivery_date,subscription_id,subscription_delivery_id,subscription_discount_paise
    ) VALUES(
      v_sub.customer_id,v_sub.customer_address_id,v_sub.service_area_id,v_sub.delivery_slot_id,
      'subscription','pending_confirmation',v_subtotal::integer,0,v_total::integer,
      CASE WHEN v_is_cod THEN 'pending'::public.payment_status_enum ELSE 'captured'::public.payment_status_enum END,
      CASE WHEN v_is_cod THEN 'cod' ELSE 'online' END,p_delivery_date,v_sub.id,v_delivery_id,v_discount
    ) RETURNING id,order_number INTO v_order_id,v_order_number;

    IF v_is_cod THEN
      INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
      VALUES(v_order_id,v_total::integer,'INR','cod','pending','cod');
    END IF;

    FOR v_item IN
      SELECT si.*,pv.variant_name,p.name AS product_name,pv.brand,pv.pack_size
      FROM public.subscription_items si
      JOIN public.product_variants pv ON pv.id=si.product_variant_id
      JOIN public.products p ON p.id=pv.product_id
      WHERE si.subscription_id=v_sub.id
      ORDER BY si.id
    LOOP
      SELECT c.new_vendor_id INTO v_vendor_id
      FROM public.subscription_item_vendor_changes c
      WHERE c.subscription_item_id=v_item.id AND c.effective_from<=p_delivery_date
      ORDER BY c.effective_from DESC LIMIT 1;
      v_vendor_id:=COALESCE(v_vendor_id,v_item.vendor_id);
      SELECT v.name INTO v_vendor_name FROM public.vendors v WHERE v.id=v_vendor_id;
      IF v_vendor_id IS NULL OR v_vendor_name IS NULL THEN
        RAISE EXCEPTION 'Subscription vendor snapshot is unavailable' USING ERRCODE='23514';
      END IF;

      v_line_total:=v_item.price_per_delivery_paise::bigint*v_item.quantity;
      INSERT INTO public.order_items(
        order_id,product_variant_id,vendor_id,milk_type,quantity,unit_price_paise,total_price_paise,
        quantity_litres,product_name_snapshot,variant_name_snapshot,brand_snapshot,
        pack_size_snapshot,vendor_name_snapshot
      ) VALUES(
        v_order_id,v_item.product_variant_id,v_vendor_id,v_item.milk_type,v_item.quantity,
        v_item.price_per_delivery_paise,v_line_total::integer,v_item.quantity_litres,
        v_item.product_name_snapshot,COALESCE(v_item.variant_name_snapshot,v_item.variant_name),
        v_item.brand,v_item.pack_size,v_vendor_name
      );
    END LOOP;

    -- Reserve each selected SKU pack count in deterministic variant order. The order
    -- transaction is rolled back in full if any required stock row is missing/short.
    FOR v_req IN
      SELECT req.variant_id,SUM(req.pack_count)::integer AS pack_count
      FROM (
        SELECT pv1.id AS variant_id,
          (pg_catalog.floor(si.quantity_litres)::integer*si.quantity)::bigint AS pack_count
        FROM public.subscription_items si
        JOIN public.product_variants chosen ON chosen.id=si.product_variant_id
        JOIN public.product_variants pv1 ON pv1.product_id=chosen.product_id
          AND pv1.unit_quantity=1 AND pv1.is_orderable
        WHERE si.subscription_id=v_sub.id AND si.quantity_litres>0.5
        UNION ALL
        SELECT pvhalf.id AS variant_id,si.quantity::bigint AS pack_count
        FROM public.subscription_items si
        JOIN public.product_variants chosen ON chosen.id=si.product_variant_id
        JOIN public.product_variants pvhalf ON pvhalf.product_id=chosen.product_id
          AND pvhalf.unit_quantity=0.5 AND pvhalf.is_orderable
        WHERE si.subscription_id=v_sub.id
          AND (si.quantity_litres=0.5 OR si.quantity_litres-pg_catalog.floor(si.quantity_litres)=0.5)
      ) req
      GROUP BY req.variant_id ORDER BY req.variant_id
    LOOP
      SELECT i.* INTO v_inventory FROM public.inventory i
      WHERE i.product_variant_id=v_req.variant_id AND i.service_area_id=v_sub.service_area_id
      FOR UPDATE;
      IF NOT FOUND OR v_inventory.available_stock-v_inventory.reserved_stock-v_inventory.safety_stock<v_req.pack_count THEN
        RAISE EXCEPTION 'Insufficient or unconfigured subscription stock for SKU %',v_req.variant_id
          USING ERRCODE='23514';
      END IF;
      UPDATE public.inventory SET reserved_stock=reserved_stock+v_req.pack_count,updated_at=pg_catalog.now()
      WHERE id=v_inventory.id;
      INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
      VALUES(v_inventory.id,v_req.pack_count,'order_reservation',v_order_id::text,
        CASE WHEN v_is_cod THEN 'Subscription COD delivery stock reservation' ELSE 'Subscription prepaid delivery stock reservation' END,NULL);
    END LOOP;

    UPDATE public.subscription_deliveries SET order_id=v_order_id WHERE id=v_delivery_id;
    UPDATE public.subscriptions
    SET next_delivery_date=CASE WHEN p_delivery_date>=end_date THEN NULL ELSE p_delivery_date+1 END,
        delivery_generation_last_date=p_delivery_date,updated_at=pg_catalog.now()
    WHERE id=v_sub.id;
    v_generated:=v_generated+1;
  END LOOP;

  RETURN QUERY SELECT v_generated,v_skipped,v_replayed;
END;
$function$;

CREATE OR REPLACE FUNCTION private.complete_subscription_delivery(p_delivery_id uuid)
 RETURNS TABLE(delivery_id uuid, delivery_status public.delivery_status_enum, was_replayed boolean)
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE v_actor uuid:=auth.uid(); v_delivery public.subscription_deliveries%ROWTYPE; v_order public.orders%ROWTYPE;
  v_inv record; v_reserved integer; v_consumed integer:=0; v_sub public.subscriptions%ROWTYPE; v_days integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  SELECT d.* INTO v_delivery FROM public.subscription_deliveries d
  WHERE d.id=p_delivery_id FOR UPDATE;
  IF NOT FOUND OR v_delivery.order_id IS NULL THEN RAISE EXCEPTION 'Subscription delivery not found' USING ERRCODE='P0002'; END IF;
  IF NOT private.is_admin_or_owner() AND NOT EXISTS (SELECT 1 FROM public.subscriptions s WHERE s.id=v_delivery.subscription_id AND s.customer_id=v_actor) THEN
    RAISE EXCEPTION 'Only assigned staff or owner/admin can complete this delivery' USING ERRCODE='42501';
  END IF;
  IF v_delivery.status='delivered' THEN
    RETURN QUERY SELECT v_delivery.id,v_delivery.status,true; RETURN;
  END IF;
  IF v_delivery.status<>'out_for_delivery' THEN RAISE EXCEPTION 'Only out-for-delivery subscriptions can be completed' USING ERRCODE='23514'; END IF;
  SELECT o.* INTO v_order FROM public.orders o WHERE o.id=v_delivery.order_id FOR UPDATE;
  IF v_order.status<>'out_for_delivery' OR v_order.order_type<>'subscription' THEN
    RAISE EXCEPTION 'Subscription order is not ready for delivery completion' USING ERRCODE='23514';
  END IF;
  FOR v_inv IN
    SELECT i.id,i.available_stock,i.reserved_stock
    FROM public.inventory i
    WHERE EXISTS (SELECT 1 FROM public.inventory_movements im
      WHERE im.inventory_id=i.id AND im.reference_id=v_order.id::text
        AND im.movement_type IN ('order_reservation','order_reservation_release'))
    ORDER BY i.id FOR UPDATE
  LOOP
    SELECT COALESCE(SUM(im.change_amount),0)::integer INTO v_reserved
    FROM public.inventory_movements im WHERE im.inventory_id=v_inv.id
      AND im.reference_id=v_order.id::text
      AND im.movement_type IN ('order_reservation','order_reservation_release');
    IF v_reserved<=0 OR v_inv.reserved_stock<v_reserved OR v_inv.available_stock<v_reserved THEN
      RAISE EXCEPTION 'Subscription inventory reservation is inconsistent' USING ERRCODE='23514';
    END IF;
    UPDATE public.inventory SET available_stock=available_stock-v_reserved,
      reserved_stock=reserved_stock-v_reserved,updated_at=pg_catalog.now() WHERE id=v_inv.id;
    INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
    VALUES(v_inv.id,-v_reserved,'order_fulfilled',v_order.id::text,
      'Subscription delivery fulfilled',v_actor);
    v_consumed:=v_consumed+1;
  END LOOP;
  IF v_consumed=0 THEN RAISE EXCEPTION 'Subscription inventory reservation is missing' USING ERRCODE='23514'; END IF;
  UPDATE public.orders SET status='delivered',updated_at=pg_catalog.now() WHERE id=v_order.id;
  INSERT INTO public.order_status_history(order_id,from_status,to_status,changed_by,note)
  VALUES(v_order.id,'out_for_delivery','delivered',v_actor,'Subscription delivery completed');
  UPDATE public.subscription_deliveries SET status='delivered',delivered_at=pg_catalog.now()
  WHERE id=p_delivery_id;
  SELECT s.* INTO v_sub FROM public.subscriptions s WHERE s.id=v_delivery.subscription_id FOR UPDATE;
  v_days:=COALESCE(v_sub.duration_days,CASE v_sub.plan_type WHEN '7_day' THEN 7 ELSE 30 END);
  IF (SELECT count(*) FROM public.subscription_deliveries d
      WHERE d.subscription_id=v_sub.id AND d.status='delivered')
     +(SELECT count(*) FROM public.subscription_skip_records sr WHERE sr.subscription_id=v_sub.id)>=v_days THEN
    UPDATE public.subscriptions SET status='completed',next_delivery_date=NULL,updated_at=pg_catalog.now()
    WHERE id=v_sub.id;
  END IF;
  RETURN QUERY SELECT p_delivery_id,'delivered'::public.delivery_status_enum,false;
END;
$function$;

COMMENT ON FUNCTION private.create_subscription_checkout(uuid,uuid,date,public.subscription_plan_enum,jsonb,uuid,text,integer) IS
  'Creates COD-active or prepaid-pending subscriptions. Prepaid activation requires trusted payment verification; this function never fabricates capture.';
COMMENT ON FUNCTION private.generate_subscription_deliveries(date) IS
  'Service-role-only generator for verified prepaid and COD subscriptions. Prepaid orders are captured with no per-delivery receivable; COD orders create per-delivery pending cash receivables.';
COMMENT ON CONSTRAINT chk_subscription_activation_payment_mode ON public.subscriptions IS
  'Active, paused and completed subscriptions require exactly one trusted payment marker; pending_payment requires neither; the two markers are mutually exclusive.';

COMMIT;
