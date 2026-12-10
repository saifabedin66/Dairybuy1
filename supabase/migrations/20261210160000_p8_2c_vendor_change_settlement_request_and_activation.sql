-- P8.2-C: create settlement-aware vendor-change request and activation gates.
BEGIN;

-- This project has one privileged operator identity. Database RPCs must
-- enforce the same identity as the server-side Admin gate, not merely a legacy
-- owner/admin role label that may exist on historical accounts.
CREATE OR REPLACE FUNCTION private.is_primary_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM auth.users u
      JOIN public.user_roles r ON r.user_id=u.id
      WHERE u.id=auth.uid()
        AND u.email_confirmed_at IS NOT NULL
        AND pg_catalog.lower(COALESCE(u.email,''))='dairybuy@gmail.com'
        AND r.role='admin'
    );
$function$;

REVOKE ALL ON FUNCTION private.is_primary_admin()
  FROM PUBLIC,anon,authenticated,service_role;


ALTER TABLE public.subscription_item_vendor_changes
  ADD COLUMN IF NOT EXISTS old_product_price_paise integer
    CHECK (old_product_price_paise IS NULL OR old_product_price_paise>0),
  ADD COLUMN IF NOT EXISTS new_product_price_paise integer
    CHECK (new_product_price_paise IS NULL OR new_product_price_paise>0),
  ADD COLUMN IF NOT EXISTS old_delivery_fee_candidate_paise integer
    CHECK (old_delivery_fee_candidate_paise IS NULL OR old_delivery_fee_candidate_paise>=0),
  ADD COLUMN IF NOT EXISTS new_delivery_fee_candidate_paise integer
    CHECK (new_delivery_fee_candidate_paise IS NULL OR new_delivery_fee_candidate_paise>=0),
  ADD COLUMN IF NOT EXISTS old_basket_delivery_fee_paise integer
    CHECK (old_basket_delivery_fee_paise IS NULL OR old_basket_delivery_fee_paise>=0),
  ADD COLUMN IF NOT EXISTS new_basket_delivery_fee_paise integer
    CHECK (new_basket_delivery_fee_paise IS NULL OR new_basket_delivery_fee_paise>=0),
  ADD COLUMN IF NOT EXISTS settlement_id uuid UNIQUE
    REFERENCES public.subscription_vendor_change_settlements(id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION private.activate_subscription_vendor_change(
  p_settlement_id uuid,
  p_subscription_id uuid,
  p_subscription_item_id uuid,
  p_new_vendor_id varchar,
  p_effective_from date,
  p_idempotency_key uuid
)
RETURNS uuid
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_sub public.subscriptions%ROWTYPE;
  v_item public.subscription_items%ROWTYPE;
  v_settlement public.subscription_vendor_change_settlements%ROWTYPE;
  v_collection public.subscription_vendor_change_collections%ROWTYPE;
  v_existing public.subscription_item_vendor_changes%ROWTYPE;
  v_quote record;
  v_old_vendor varchar(100);
  v_change_id uuid;
  v_old_product integer;
  v_new_product integer;
  v_old_item_fee integer;
  v_new_item_fee integer;
  v_old_basket_fee integer;
  v_new_basket_fee integer;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;
  IF p_subscription_id IS NULL OR p_subscription_item_id IS NULL
     OR p_new_vendor_id IS NULL OR p_effective_from IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Subscription, item, vendor, date and idempotency key are required' USING ERRCODE='22023';
  END IF;
  IF p_effective_from < (pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date + 1 THEN
    RAISE EXCEPTION 'Vendor change effective date has passed; request a fresh quote' USING ERRCODE='23514';
  END IF;

  IF p_settlement_id IS NOT NULL THEN
    SELECT s.* INTO v_settlement
    FROM public.subscription_vendor_change_settlements s
    WHERE s.id=p_settlement_id
    FOR UPDATE;
    IF NOT FOUND OR v_settlement.subscription_id<>p_subscription_id
       OR v_settlement.subscription_item_id<>p_subscription_item_id
       OR v_settlement.new_vendor_id<>p_new_vendor_id
       OR v_settlement.effective_from<>p_effective_from
       OR v_settlement.idempotency_key<>p_idempotency_key THEN
      RAISE EXCEPTION 'Settlement snapshot does not match vendor-change activation request' USING ERRCODE='23514';
    END IF;

    IF v_settlement.settlement_direction='customer_pays' THEN
      IF v_settlement.status<>'collected' THEN
        RAISE EXCEPTION 'Higher-price vendor change requires confirmed surcharge collection' USING ERRCODE='23514';
      END IF;
      SELECT c.* INTO v_collection
      FROM public.subscription_vendor_change_collections c
      WHERE c.settlement_id=v_settlement.id
      FOR UPDATE;
      IF NOT FOUND OR v_collection.status<>'collected'
         OR v_collection.amount_collected_paise<>v_collection.amount_due_paise
         OR v_collection.collected_by_staff_id IS DISTINCT FROM v_collection.assigned_staff_id
         OR (v_collection.collected_by_staff_id IS DISTINCT FROM v_actor AND NOT private.is_admin_or_owner())
         OR v_collection.delivery_date IS DISTINCT FROM v_settlement.collection_delivery_date
         OR v_collection.delivery_date>=v_settlement.effective_from THEN
        RAISE EXCEPTION 'Assigned delivery staff must confirm the exact surcharge before vendor activation' USING ERRCODE='23514';
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.subscription_deliveries d
        WHERE d.id=v_collection.delivery_id
          AND d.subscription_id=v_settlement.subscription_id
          AND d.delivery_date=v_collection.delivery_date
          AND d.delivery_date=(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date
          AND d.status='delivered'
          AND d.delivered_at IS NOT NULL
          AND d.assigned_staff_id=v_collection.assigned_staff_id
      ) THEN
        RAISE EXCEPTION 'Surcharge collection must be linked to the assigned staff member after delivery' USING ERRCODE='23514';
      END IF;
    ELSE
      IF v_settlement.status<>'approved'
         OR v_settlement.wallet_transaction_id IS NULL
         OR v_settlement.reviewed_by_admin_id IS DISTINCT FROM v_actor
         OR NOT private.is_primary_admin()
         OR NOT EXISTS (
           SELECT 1 FROM public.customer_wallet_transactions t
           WHERE t.id=v_settlement.wallet_transaction_id
             AND t.customer_id=v_settlement.customer_id
             AND t.direction='credit'
             AND t.amount_paise=pg_catalog.abs(v_settlement.total_difference_paise)
             AND t.source_type='subscription_vendor_change'
             AND t.source_id=v_settlement.id
         ) THEN
        RAISE EXCEPTION 'Primary Admin-approved wallet credit is required before vendor activation' USING ERRCODE='42501';
      END IF;
    END IF;

    v_old_vendor:=v_settlement.old_vendor_id;
    v_old_product:=v_settlement.old_product_price_paise;
    v_new_product:=v_settlement.new_product_price_paise;
    v_old_item_fee:=v_settlement.old_delivery_fee_candidate_paise;
    v_new_item_fee:=v_settlement.new_delivery_fee_candidate_paise;
    v_old_basket_fee:=v_settlement.old_basket_delivery_fee_paise;
    v_new_basket_fee:=v_settlement.new_basket_delivery_fee_paise;
  ELSE
    SELECT * INTO v_quote
    FROM private.quote_subscription_item_vendor_change(
      p_subscription_id,p_subscription_item_id,p_new_vendor_id,p_effective_from
    );
    IF NOT FOUND OR v_quote.total_difference_paise<>0 THEN
      RAISE EXCEPTION 'A non-zero vendor price difference requires a settlement ledger' USING ERRCODE='23514';
    END IF;
    v_old_vendor:=v_quote.old_vendor_id;
    v_old_product:=v_quote.old_product_price_paise;
    v_new_product:=v_quote.new_product_price_paise;
    v_old_item_fee:=v_quote.old_delivery_fee_candidate_paise;
    v_new_item_fee:=v_quote.new_delivery_fee_candidate_paise;
    v_old_basket_fee:=v_quote.old_basket_delivery_fee_paise;
    v_new_basket_fee:=v_quote.new_basket_delivery_fee_paise;
  END IF;

  SELECT s.* INTO v_sub
  FROM public.subscriptions s
  WHERE s.id=p_subscription_id
    AND (p_settlement_id IS NOT NULL OR s.customer_id=v_actor OR private.is_admin_or_owner())
  FOR UPDATE;
  IF NOT FOUND OR v_sub.status<>'active' OR v_sub.billing_model<>'prepaid_package_cod' THEN
    RAISE EXCEPTION 'Only an active prepaid subscription can activate a repriced vendor change' USING ERRCODE='23514';
  END IF;
  SELECT i.* INTO v_item
  FROM public.subscription_items i
  WHERE i.id=p_subscription_item_id AND i.subscription_id=v_sub.id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription item not found' USING ERRCODE='P0002';
  END IF;

  SELECT c.* INTO v_existing
  FROM public.subscription_item_vendor_changes c
  WHERE c.subscription_item_id=v_item.id AND c.idempotency_key=p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.subscription_id<>v_sub.id OR v_existing.new_vendor_id<>p_new_vendor_id
       OR v_existing.effective_from<>p_effective_from
       OR v_existing.settlement_id IS DISTINCT FROM p_settlement_id THEN
      RAISE EXCEPTION 'Vendor-change idempotency key was reused with a different request' USING ERRCODE='23505';
    END IF;
    RETURN v_existing.id;
  END IF;

  SELECT c.new_vendor_id INTO v_old_vendor
  FROM public.subscription_item_vendor_changes c
  WHERE c.subscription_item_id=v_item.id AND c.effective_from<=p_effective_from
  ORDER BY c.effective_from DESC LIMIT 1;
  v_old_vendor:=COALESCE(v_old_vendor,v_item.vendor_id);
  IF p_settlement_id IS NULL THEN
    IF v_old_vendor IS DISTINCT FROM v_quote.old_vendor_id THEN
      RAISE EXCEPTION 'Scheduled old vendor changed after the settlement quote; request a fresh quote' USING ERRCODE='23514';
    END IF;
  ELSE
    IF v_old_vendor IS DISTINCT FROM v_settlement.old_vendor_id THEN
      RAISE EXCEPTION 'Scheduled old vendor changed after the settlement quote; request a fresh quote' USING ERRCODE='23514';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscription_item_vendor_changes c
    WHERE c.subscription_item_id=v_item.id AND c.effective_from>=p_effective_from
  ) THEN
    RAISE EXCEPTION 'A vendor change is already scheduled on or after this effective date' USING ERRCODE='23514';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.vendors v
    JOIN public.vendor_products vp ON vp.vendor_id=v.id
    JOIN public.product_variants pv ON pv.id=v_item.product_variant_id
    JOIN public.products p ON p.id=pv.product_id
    WHERE v.id=p_new_vendor_id AND v.is_approved AND v.ordering_enabled
      AND vp.product_id=pv.product_id AND vp.milk_type=v_item.milk_type AND vp.is_active
      AND (
        (p.product_type='standard_milk' AND v.vendor_type='milk_vendor')
        OR (p.product_type='canteen_milk' AND v.vendor_type='canteen_vendor'
          AND p_new_vendor_id='canteen-milk-centre')
      )
  ) THEN
    RAISE EXCEPTION 'Replacement vendor is no longer approved for this subscription item' USING ERRCODE='23514';
  END IF;

  INSERT INTO public.subscription_item_vendor_changes(
    subscription_id,subscription_item_id,old_vendor_id,new_vendor_id,effective_from,
    idempotency_key,created_by,old_product_price_paise,new_product_price_paise,
    old_delivery_fee_candidate_paise,new_delivery_fee_candidate_paise,
    old_basket_delivery_fee_paise,new_basket_delivery_fee_paise,settlement_id
  ) VALUES(
    v_sub.id,v_item.id,v_old_vendor,p_new_vendor_id,p_effective_from,
    p_idempotency_key,v_actor,v_old_product,v_new_product,
    v_old_item_fee,v_new_item_fee,v_old_basket_fee,v_new_basket_fee,p_settlement_id
  ) RETURNING id INTO v_change_id;

  IF p_settlement_id IS NOT NULL THEN
    UPDATE public.subscription_vendor_change_settlements
    SET status='activated',vendor_change_id=v_change_id,updated_at=pg_catalog.now()
    WHERE id=p_settlement_id;
  END IF;

  INSERT INTO public.subscription_lifecycle_events(subscription_id,actor_id,event_type,effective_date,metadata)
  VALUES(v_sub.id,v_actor,'vendor_change_scheduled',p_effective_from,
    pg_catalog.jsonb_build_object(
      'subscription_item_id',v_item.id,
      'old_vendor_id',v_old_vendor,
      'new_vendor_id',p_new_vendor_id,
      'settlement_id',p_settlement_id,
      'old_product_price_paise',v_old_product,
      'new_product_price_paise',v_new_product,
      'old_basket_delivery_fee_paise',v_old_basket_fee,
      'new_basket_delivery_fee_paise',v_new_basket_fee
    ));

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.activated','subscription_item_vendor_changes',v_change_id::text,
    pg_catalog.jsonb_build_object('vendor_id',v_old_vendor),
    pg_catalog.jsonb_build_object(
      'vendor_id',p_new_vendor_id,'effective_from',p_effective_from,
      'settlement_id',p_settlement_id,'old_product_price_paise',v_old_product,
      'new_product_price_paise',v_new_product,'old_basket_delivery_fee_paise',v_old_basket_fee,
      'new_basket_delivery_fee_paise',v_new_basket_fee
    ));
  RETURN v_change_id;
END;
$function$;

REVOKE ALL ON FUNCTION private.activate_subscription_vendor_change(uuid,uuid,uuid,varchar,date,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.request_subscription_item_vendor_change_settlement(
  p_subscription_id uuid,
  p_subscription_item_id uuid,
  p_new_vendor_id varchar,
  p_effective_from date,
  p_idempotency_key uuid
)
RETURNS TABLE(
  settlement_id uuid,
  vendor_change_id uuid,
  subscription_id uuid,
  subscription_item_id uuid,
  settlement_direction text,
  status text,
  amount_paise bigint,
  eligible_delivery_count integer,
  collection_delivery_date date,
  effective_from date,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_fingerprint text;
  v_existing public.subscription_vendor_change_settlements%ROWTYPE;
  v_existing_change public.subscription_item_vendor_changes%ROWTYPE;
  v_sub public.subscriptions%ROWTYPE;
  v_item public.subscription_items%ROWTYPE;
  v_quote record;
  v_collection_date date;
  v_settlement_id uuid;
  v_change_id uuid;
  v_status text;
  v_direction text;
  v_amount bigint;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;
  IF p_subscription_id IS NULL OR p_subscription_item_id IS NULL
     OR p_new_vendor_id IS NULL OR p_effective_from IS NULL OR p_idempotency_key IS NULL THEN
    RAISE EXCEPTION 'Subscription, item, vendor, effective date and idempotency key are required' USING ERRCODE='22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(v_actor::text||':'||p_idempotency_key::text,0)
  );
  v_fingerprint:=pg_catalog.md5(pg_catalog.concat_ws('|',v_actor::text,p_subscription_id::text,
    p_subscription_item_id::text,p_new_vendor_id,p_effective_from::text));

  SELECT s.* INTO v_existing
  FROM public.subscription_vendor_change_settlements s
  WHERE s.idempotency_key=p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.request_fingerprint<>v_fingerprint OR v_existing.created_by<>v_actor THEN
      RAISE EXCEPTION 'Settlement idempotency key was reused with a different request' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_existing.vendor_change_id,v_existing.subscription_id,
      v_existing.subscription_item_id,v_existing.settlement_direction,v_existing.status,
      pg_catalog.abs(v_existing.total_difference_paise),v_existing.eligible_delivery_count,
      v_existing.collection_delivery_date,v_existing.effective_from,true;
    RETURN;
  END IF;

  SELECT c.* INTO v_existing_change
  FROM public.subscription_item_vendor_changes c
  WHERE c.subscription_item_id=p_subscription_item_id AND c.idempotency_key=p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing_change.subscription_id<>p_subscription_id
       OR v_existing_change.new_vendor_id<>p_new_vendor_id
       OR v_existing_change.effective_from<>p_effective_from
       OR v_existing_change.created_by<>v_actor THEN
      RAISE EXCEPTION 'Vendor-change idempotency key was reused with a different request' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT NULL::uuid,v_existing_change.id,v_existing_change.subscription_id,
      v_existing_change.subscription_item_id,'no_settlement'::text,'activated'::text,0::bigint,
      0::integer,NULL::date,v_existing_change.effective_from,true;
    RETURN;
  END IF;

  SELECT s.* INTO v_sub
  FROM public.subscriptions s
  WHERE s.id=p_subscription_id AND (s.customer_id=v_actor OR private.is_admin_or_owner())
  FOR UPDATE;
  IF NOT FOUND OR v_sub.status<>'active' OR v_sub.billing_model<>'prepaid_package_cod' THEN
    RAISE EXCEPTION 'Only an active owned prepaid subscription can request vendor repricing' USING ERRCODE='23514';
  END IF;
  SELECT i.* INTO v_item
  FROM public.subscription_items i
  WHERE i.id=p_subscription_item_id AND i.subscription_id=v_sub.id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Subscription item not found' USING ERRCODE='P0002';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.subscription_vendor_change_settlements s
    WHERE s.subscription_item_id=v_item.id
      AND s.status IN ('pending_collection','pending_admin_approval','collected','disputed')
  ) THEN
    RAISE EXCEPTION 'This subscription item already has an unsettled vendor-change request' USING ERRCODE='23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.subscription_item_vendor_changes c
    WHERE c.subscription_item_id=v_item.id AND c.effective_from>=p_effective_from
  ) THEN
    RAISE EXCEPTION 'A vendor change is already scheduled on or after this effective date' USING ERRCODE='23514';
  END IF;

  SELECT * INTO v_quote
  FROM private.quote_subscription_item_vendor_change(
    p_subscription_id,p_subscription_item_id,p_new_vendor_id,p_effective_from
  );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Unable to produce a vendor repricing quote' USING ERRCODE='23514';
  END IF;

  IF v_quote.total_difference_paise=0 THEN
    v_change_id:=private.activate_subscription_vendor_change(
      NULL,p_subscription_id,p_subscription_item_id,p_new_vendor_id,p_effective_from,p_idempotency_key
    );
    RETURN QUERY SELECT NULL::uuid,v_change_id,v_sub.id,v_item.id,'no_settlement'::text,
      'activated'::text,0::bigint,v_quote.eligible_delivery_count,NULL::date,p_effective_from,false;
    RETURN;
  END IF;

  IF v_quote.total_difference_paise>0 THEN
    v_direction:='customer_pays';
    v_status:='pending_collection';
    SELECT a.delivery_date INTO v_collection_date
    FROM public.subscription_day_allocations a
    LEFT JOIN public.subscription_deliveries d
      ON d.subscription_id=a.subscription_id AND d.delivery_date=a.delivery_date
    WHERE a.subscription_id=v_sub.id
      AND a.delivery_date<(p_effective_from)
      AND a.delivery_date>=(pg_catalog.now() AT TIME ZONE 'Asia/Kolkata')::date
      AND a.status='scheduled' AND a.refunded_amount_paise=0
      AND (d.id IS NULL OR (d.order_id IS NOT NULL AND d.status IN ('scheduled','assigned','out_for_delivery')))
      AND NOT EXISTS (
        SELECT 1 FROM public.subscription_skip_records sr
        WHERE sr.subscription_id=a.subscription_id AND sr.skip_date=a.delivery_date
      )
    ORDER BY a.delivery_date
    LIMIT 1;
    IF v_collection_date IS NULL THEN
      RAISE EXCEPTION 'Higher-price changes must collect the surcharge on an eligible delivery before the new vendor effective date' USING ERRCODE='23514';
    END IF;
  ELSE
    v_direction:='wallet_credit';
    v_status:='pending_admin_approval';
    v_collection_date:=NULL;
  END IF;

  v_amount:=pg_catalog.abs(v_quote.total_difference_paise);
  INSERT INTO public.subscription_vendor_change_settlements(
    subscription_id,subscription_item_id,customer_id,old_vendor_id,new_vendor_id,
    effective_from,collection_delivery_date,old_product_price_paise,new_product_price_paise,
    old_delivery_fee_candidate_paise,new_delivery_fee_candidate_paise,
    old_basket_delivery_fee_paise,new_basket_delivery_fee_paise,quantity,
    eligible_delivery_count,difference_per_delivery_paise,total_difference_paise,
    settlement_direction,status,idempotency_key,request_fingerprint,created_by
  ) VALUES(
    v_sub.id,v_item.id,v_sub.customer_id,v_quote.old_vendor_id,v_quote.new_vendor_id,
    v_quote.effective_from,v_collection_date,v_quote.old_product_price_paise,v_quote.new_product_price_paise,
    v_quote.old_delivery_fee_candidate_paise,v_quote.new_delivery_fee_candidate_paise,
    v_quote.old_basket_delivery_fee_paise,v_quote.new_basket_delivery_fee_paise,v_quote.quantity,
    v_quote.eligible_delivery_count,v_quote.difference_per_delivery_paise,v_quote.total_difference_paise,
    v_direction,v_status,p_idempotency_key,v_fingerprint,v_actor
  ) RETURNING id INTO v_settlement_id;

  IF v_direction='customer_pays' THEN
    INSERT INTO public.subscription_vendor_change_collections(
      settlement_id,subscription_id,delivery_date,amount_due_paise,status,idempotency_key,request_fingerprint
    ) VALUES(
      v_settlement_id,v_sub.id,v_collection_date,v_amount,'pending',pg_catalog.gen_random_uuid(),
      pg_catalog.md5(v_settlement_id::text||':'||v_amount::text||':'||v_collection_date::text)
    );
  END IF;

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.settlement_requested',
    'subscription_vendor_change_settlements',v_settlement_id::text,NULL,
    pg_catalog.jsonb_build_object(
      'subscription_id',v_sub.id,'subscription_item_id',v_item.id,
      'old_vendor_id',v_quote.old_vendor_id,'new_vendor_id',v_quote.new_vendor_id,
      'effective_from',p_effective_from,'collection_delivery_date',v_collection_date,
      'direction',v_direction,'amount_paise',v_amount,
      'eligible_delivery_count',v_quote.eligible_delivery_count,
      'difference_per_delivery_paise',v_quote.difference_per_delivery_paise
    ));

  RETURN QUERY SELECT v_settlement_id,NULL::uuid,v_sub.id,v_item.id,v_direction,v_status,
    v_amount,v_quote.eligible_delivery_count,v_collection_date,p_effective_from,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.request_subscription_item_vendor_change_settlement(uuid,uuid,varchar,date,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.request_subscription_item_vendor_change_settlement(
  p_subscription_id uuid,
  p_subscription_item_id uuid,
  p_new_vendor_id varchar,
  p_effective_from date,
  p_idempotency_key uuid
)
RETURNS TABLE(
  settlement_id uuid,
  vendor_change_id uuid,
  subscription_id uuid,
  subscription_item_id uuid,
  settlement_direction text,
  status text,
  amount_paise bigint,
  eligible_delivery_count integer,
  collection_delivery_date date,
  effective_from date,
  was_replayed boolean
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.request_subscription_item_vendor_change_settlement(
    p_subscription_id,p_subscription_item_id,p_new_vendor_id,p_effective_from,p_idempotency_key
  );
$function$;

REVOKE ALL ON FUNCTION public.request_subscription_item_vendor_change_settlement(uuid,uuid,varchar,date,uuid)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.request_subscription_item_vendor_change_settlement(uuid,uuid,varchar,date,uuid)
  TO authenticated;

COMMENT ON FUNCTION public.request_subscription_item_vendor_change_settlement(uuid,uuid,varchar,date,uuid) IS
'Creates an idempotent vendor repricing settlement request. Positive deltas await cash on a prior eligible delivery; negative deltas await Primary Admin wallet approval; zero deltas activate without a settlement.';


-- The legacy same-price RPC remains callable for compatibility, but it cannot
-- insert a competing change while a repricing settlement is pending.
CREATE OR REPLACE FUNCTION private.guard_subscription_item_vendor_change_settlement()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $guard$
DECLARE
  v_settlement public.subscription_vendor_change_settlements%ROWTYPE;
  v_quote record;
BEGIN
  IF NEW.settlement_id IS NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.subscription_vendor_change_settlements s
      WHERE s.subscription_item_id=NEW.subscription_item_id
        AND s.status IN ('pending_collection','pending_admin_approval','collected','disputed')
    ) THEN
      RAISE EXCEPTION 'A pending vendor repricing settlement blocks legacy vendor-change activation' USING ERRCODE='23514';
    END IF;
    -- The old public RPC predates the product-only + max-once basket-fee
    -- contract. Recompute the authoritative quote at the trigger boundary so
    -- it cannot schedule a non-zero change without a settlement row.
    SELECT * INTO v_quote
    FROM private.quote_subscription_item_vendor_change(
      NEW.subscription_id,NEW.subscription_item_id,NEW.new_vendor_id,NEW.effective_from
    );
    IF NOT FOUND OR v_quote.total_difference_paise<>0
       OR v_quote.old_vendor_id IS DISTINCT FROM NEW.old_vendor_id
       OR NEW.old_product_price_paise IS DISTINCT FROM v_quote.old_product_price_paise
       OR NEW.new_product_price_paise IS DISTINCT FROM v_quote.new_product_price_paise
       OR NEW.old_delivery_fee_candidate_paise IS DISTINCT FROM v_quote.old_delivery_fee_candidate_paise
       OR NEW.new_delivery_fee_candidate_paise IS DISTINCT FROM v_quote.new_delivery_fee_candidate_paise
       OR NEW.old_basket_delivery_fee_paise IS DISTINCT FROM v_quote.old_basket_delivery_fee_paise
       OR NEW.new_basket_delivery_fee_paise IS DISTINCT FROM v_quote.new_basket_delivery_fee_paise THEN
      RAISE EXCEPTION 'A non-zero, stale or incomplete vendor price snapshot requires the settlement ledger' USING ERRCODE='23514';
    END IF;
  ELSE
    SELECT s.* INTO v_settlement
    FROM public.subscription_vendor_change_settlements s
    WHERE s.id=NEW.settlement_id
    FOR UPDATE;
    IF NOT FOUND
       OR v_settlement.subscription_id<>NEW.subscription_id
       OR v_settlement.subscription_item_id<>NEW.subscription_item_id
       OR v_settlement.old_vendor_id<>NEW.old_vendor_id
       OR v_settlement.new_vendor_id<>NEW.new_vendor_id
       OR v_settlement.effective_from<>NEW.effective_from
       OR v_settlement.idempotency_key<>NEW.idempotency_key
       OR NEW.old_product_price_paise IS DISTINCT FROM v_settlement.old_product_price_paise
       OR NEW.new_product_price_paise IS DISTINCT FROM v_settlement.new_product_price_paise
       OR NEW.old_delivery_fee_candidate_paise IS DISTINCT FROM v_settlement.old_delivery_fee_candidate_paise
       OR NEW.new_delivery_fee_candidate_paise IS DISTINCT FROM v_settlement.new_delivery_fee_candidate_paise
       OR NEW.old_basket_delivery_fee_paise IS DISTINCT FROM v_settlement.old_basket_delivery_fee_paise
       OR NEW.new_basket_delivery_fee_paise IS DISTINCT FROM v_settlement.new_basket_delivery_fee_paise
       OR v_settlement.status NOT IN ('collected','approved') THEN
      RAISE EXCEPTION 'Vendor-change row must be backed by a confirmed settlement state' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END;
$guard$;

REVOKE ALL ON FUNCTION private.guard_subscription_item_vendor_change_settlement()
  FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS trg_guard_subscription_item_vendor_change_settlement
  ON public.subscription_item_vendor_changes;
CREATE TRIGGER trg_guard_subscription_item_vendor_change_settlement
BEFORE INSERT ON public.subscription_item_vendor_changes
FOR EACH ROW EXECUTE FUNCTION private.guard_subscription_item_vendor_change_settlement();

COMMIT;
