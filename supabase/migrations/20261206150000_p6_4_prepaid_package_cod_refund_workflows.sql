-- P6.4-B/C: prepaid package COD collection and approval-gated wallet refunds.
-- Additive only. Existing subscription rows remain legacy_per_delivery.
BEGIN;

-- One-time COD orders may optionally consume wallet credits. The persisted order total
-- becomes the remaining COD payable; the gross subtotal/fee and wallet debit remain auditable.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS wallet_applied_paise integer NOT NULL DEFAULT 0
  CHECK (wallet_applied_paise >= 0);

ALTER TABLE public.orders DROP CONSTRAINT IF EXISTS chk_order_total_match;
ALTER TABLE public.orders ADD CONSTRAINT chk_order_total_match CHECK (
  total_paise = subtotal_paise + delivery_fee_paise
    - COALESCE(subscription_discount_paise,0) - wallet_applied_paise
);

CREATE OR REPLACE FUNCTION private.apply_customer_wallet_to_cod_order(p_order_id uuid)
RETURNS TABLE(order_id uuid,wallet_applied_paise integer,remaining_cod_paise integer,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $wallet_apply$
DECLARE v_actor uuid:=auth.uid(); v_order public.orders%ROWTYPE; v_wallet public.customer_wallet_accounts%ROWTYPE;
  v_existing public.customer_wallet_transactions%ROWTYPE; v_apply integer; v_remaining integer; v_payment public.payments%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  SELECT o.* INTO v_order FROM public.orders o
  WHERE o.id=p_order_id AND o.customer_id=v_actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found' USING ERRCODE='P0002'; END IF;
  IF v_order.order_type<>'one_time' OR v_order.payment_method<>'cod' THEN
    RAISE EXCEPTION 'Wallet can currently be used only on one-time COD orders' USING ERRCODE='23514';
  END IF;
  SELECT t.* INTO v_existing FROM public.customer_wallet_transactions t
  WHERE t.source_type='order_payment' AND t.source_id=v_order.id AND t.direction='debit' FOR UPDATE;
  IF FOUND THEN
    RETURN QUERY SELECT v_order.id,v_order.wallet_applied_paise,v_order.total_paise,true; RETURN;
  END IF;
  IF v_order.status NOT IN ('pending_confirmation','confirmed') OR v_order.payment_status<>'pending'::public.payment_status_enum
     OR v_order.wallet_applied_paise<>0 THEN
    RAISE EXCEPTION 'This order is no longer eligible for wallet application' USING ERRCODE='23514';
  END IF;
  SELECT p.* INTO v_payment FROM public.payments p
  WHERE p.order_id=v_order.id AND p.gateway='cod' AND p.method='cod' AND p.status='pending' FOR UPDATE;
  IF NOT FOUND OR v_payment.amount_paise<>v_order.total_paise THEN
    RAISE EXCEPTION 'Matching unpaid COD payment is required before wallet application' USING ERRCODE='23514';
  END IF;
  SELECT w.* INTO v_wallet FROM public.customer_wallet_accounts w WHERE w.customer_id=v_actor FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance_paise<=0 THEN
    RETURN QUERY SELECT v_order.id,0,v_order.total_paise,false; RETURN;
  END IF;
  v_apply:=least(v_wallet.balance_paise,v_order.total_paise)::integer;
  v_remaining:=v_order.total_paise-v_apply;
  INSERT INTO public.customer_wallet_transactions(
    wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description
  ) VALUES(v_wallet.id,v_actor,'debit',v_apply,'order_payment',v_order.id,v_order.id,
    'Wallet applied to Dairybuy order '||v_order.order_number);
  UPDATE public.customer_wallet_accounts SET balance_paise=balance_paise-v_apply,updated_at=now()
  WHERE id=v_wallet.id;
  UPDATE public.orders SET wallet_applied_paise=v_apply,total_paise=v_remaining,
    payment_status=CASE WHEN v_remaining=0 THEN 'captured'::public.payment_status_enum ELSE 'pending'::public.payment_status_enum END,
    updated_at=now()
  WHERE id=v_order.id;
  UPDATE public.payments SET
    amount_paise=CASE WHEN v_remaining=0 THEN v_apply ELSE v_remaining END,
    gateway=CASE WHEN v_remaining=0 THEN 'wallet' ELSE 'cod' END,
    method=CASE WHEN v_remaining=0 THEN 'wallet' ELSE 'cod' END,
    status=CASE WHEN v_remaining=0 THEN 'captured' ELSE 'pending' END,updated_at=now()
  WHERE id=v_payment.id;
  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'wallet.applied_to_order','orders',v_order.id::text,
    jsonb_build_object('total_paise',v_order.total_paise,'wallet_applied_paise',0),
    jsonb_build_object('total_paise',v_remaining,'wallet_applied_paise',v_apply));
  RETURN QUERY SELECT v_order.id,v_apply,v_remaining,false;
END;
$wallet_apply$;
REVOKE ALL ON FUNCTION private.apply_customer_wallet_to_cod_order(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION private.create_cod_order_with_wallet(
  p_address_id uuid,p_delivery_slot_id uuid,p_delivery_date date,p_idempotency_key uuid,
  p_delivery_notes text DEFAULT NULL,p_use_wallet boolean DEFAULT false
)
RETURNS TABLE(order_id uuid,order_number varchar,total_paise integer,wallet_applied_paise integer,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $wallet_create$
DECLARE v_order record; v_wallet record;
BEGIN
  SELECT * INTO v_order FROM private.create_cod_order(
    p_address_id,p_delivery_slot_id,p_delivery_date,p_idempotency_key,p_delivery_notes
  );
  IF p_use_wallet THEN
    SELECT * INTO v_wallet FROM private.apply_customer_wallet_to_cod_order(v_order.order_id);
  ELSE
    SELECT v_order.order_id AS order_id,COALESCE(o.wallet_applied_paise,0)::integer AS wallet_applied_paise,v_order.total_paise AS remaining_cod_paise,false AS was_replayed INTO v_wallet FROM public.orders o WHERE o.id=v_order.order_id;
  END IF;
  RETURN QUERY SELECT v_order.order_id,v_order.order_number,v_wallet.remaining_cod_paise,
    v_wallet.wallet_applied_paise,(v_order.was_replayed OR v_wallet.was_replayed);
END;
$wallet_create$;
REVOKE ALL ON FUNCTION private.create_cod_order_with_wallet(uuid,uuid,date,uuid,text,boolean)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.create_cod_order_with_wallet(
  p_address_id uuid,p_delivery_slot_id uuid,p_delivery_date date,p_idempotency_key uuid,
  p_delivery_notes text DEFAULT NULL,p_use_wallet boolean DEFAULT false
)
RETURNS TABLE(order_id uuid,order_number varchar,total_paise integer,wallet_applied_paise integer,was_replayed boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=''
AS $wallet_wrapper$ SELECT * FROM private.create_cod_order_with_wallet(
  p_address_id,p_delivery_slot_id,p_delivery_date,p_idempotency_key,p_delivery_notes,p_use_wallet
); $wallet_wrapper$;
REVOKE ALL ON FUNCTION public.create_cod_order_with_wallet(uuid,uuid,date,uuid,text,boolean)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.create_cod_order_with_wallet(uuid,uuid,date,uuid,text,boolean) TO authenticated;

-- Only the trusted COD checkout audit event marks a newly created subscription as prepaid.
-- Directly inserted legacy/test subscriptions remain on the legacy billing model.
DROP TRIGGER IF EXISTS p6_4_mark_new_subscription_billing_model ON public.subscriptions;
DROP TRIGGER IF EXISTS p6_4_create_day_allocations ON public.payments;

CREATE OR REPLACE FUNCTION private.p6_4_activate_prepaid_subscription()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $function$
DECLARE v_sub_id uuid; v_sub public.subscriptions%ROWTYPE; v_payment public.payments%ROWTYPE;
  v_days integer; v_base integer; v_remainder integer; v_i integer;
BEGIN
  IF NEW.action<>'subscription.cod.activated' OR NEW.table_name<>'subscriptions' THEN RETURN NEW; END IF;
  BEGIN
    v_sub_id:=NEW.record_id::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Subscription COD audit event has an invalid record id' USING ERRCODE='23514';
  END;
  SELECT s.* INTO v_sub FROM public.subscriptions s WHERE s.id=v_sub_id FOR UPDATE;
  IF NOT FOUND OR v_sub.cod_activated_at IS NULL OR v_sub.payment_verified_at IS NOT NULL THEN
    RAISE EXCEPTION 'COD checkout audit event does not reference an eligible new subscription' USING ERRCODE='23514';
  END IF;
  UPDATE public.subscriptions SET billing_model='prepaid_package_cod',updated_at=now() WHERE id=v_sub.id;
  SELECT p.* INTO v_payment FROM public.payments p
  WHERE p.subscription_id=v_sub.id AND p.order_id IS NULL
    AND p.gateway='cod' AND p.method='cod' AND p.status='pending'
  FOR UPDATE;
  IF NOT FOUND OR v_payment.amount_paise IS DISTINCT FROM v_sub.total_paise OR v_payment.amount_paise<=0 THEN
    RAISE EXCEPTION 'Prepaid package payment does not match the frozen subscription total' USING ERRCODE='23514';
  END IF;
  v_days:=COALESCE(v_sub.duration_days,CASE v_sub.plan_type WHEN '7_day' THEN 7 ELSE 30 END);
  IF v_days NOT IN (7,30) THEN RAISE EXCEPTION 'Unsupported prepaid package duration' USING ERRCODE='23514'; END IF;
  v_base:=v_payment.amount_paise/v_days;
  v_remainder:=v_payment.amount_paise%v_days;
  FOR v_i IN 0..(v_days-1) LOOP
    INSERT INTO public.subscription_day_allocations(subscription_id,delivery_date,allocated_amount_paise,status)
    VALUES(v_sub.id,v_sub.start_date+v_i,v_base+CASE WHEN v_i<v_remainder THEN 1 ELSE 0 END,'scheduled');
  END LOOP;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.p6_4_activate_prepaid_subscription() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_activate_prepaid_subscription ON public.audit_logs;
CREATE TRIGGER p6_4_activate_prepaid_subscription
AFTER INSERT ON public.audit_logs
FOR EACH ROW
WHEN (NEW.action='subscription.cod.activated' AND NEW.table_name='subscriptions')
EXECUTE FUNCTION private.p6_4_activate_prepaid_subscription();

-- Preserve the package allocation on fulfilment rows; legacy delivery totals remain untouched.
CREATE OR REPLACE FUNCTION private.p6_4_apply_day_allocation_to_delivery()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_model text; v_allocation integer; v_daily_subtotal bigint; v_daily_fee integer;
BEGIN
  SELECT s.billing_model INTO v_model FROM public.subscriptions s WHERE s.id=NEW.subscription_id;
  IF v_model='prepaid_package_cod' THEN
    SELECT a.allocated_amount_paise INTO v_allocation
    FROM public.subscription_day_allocations a
    WHERE a.subscription_id=NEW.subscription_id AND a.delivery_date=NEW.delivery_date;
    IF NOT FOUND THEN RAISE EXCEPTION 'Prepaid subscription day allocation is missing' USING ERRCODE='23514'; END IF;
    SELECT COALESCE(SUM(si.price_per_delivery_paise::bigint*si.quantity),0),
           COALESCE(MAX(si.delivery_fee_per_delivery_paise),0)
      INTO v_daily_subtotal,v_daily_fee
    FROM public.subscription_items si WHERE si.subscription_id=NEW.subscription_id;
    IF v_daily_subtotal+v_daily_fee<v_allocation OR v_daily_subtotal+v_daily_fee>2147483647 THEN
      RAISE EXCEPTION 'Prepaid day allocation is inconsistent with frozen daily prices' USING ERRCODE='23514';
    END IF;
    NEW.subtotal_paise:=v_daily_subtotal::integer;
    NEW.delivery_fee_paise:=v_daily_fee;
    NEW.discount_paise:=(v_daily_subtotal+v_daily_fee-v_allocation)::integer;
    NEW.total_paise:=v_allocation;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.p6_4_apply_day_allocation_to_delivery() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_apply_day_allocation_to_delivery ON public.subscription_deliveries;
CREATE TRIGGER p6_4_apply_day_allocation_to_delivery
BEFORE INSERT ON public.subscription_deliveries
FOR EACH ROW EXECUTE FUNCTION private.p6_4_apply_day_allocation_to_delivery();

-- Subscription fulfilment orders use the day allocation and never create per-day COD receivables.
CREATE OR REPLACE FUNCTION private.p6_4_apply_day_allocation_to_order()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_allocation integer; v_model text; v_payment_captured boolean; v_daily_subtotal bigint; v_daily_fee integer;
BEGIN
  IF NEW.order_type<>'subscription' OR NEW.subscription_id IS NULL THEN RETURN NEW; END IF;
  SELECT s.billing_model INTO v_model FROM public.subscriptions s WHERE s.id=NEW.subscription_id;
  IF v_model<>'prepaid_package_cod' THEN RETURN NEW; END IF;
  SELECT a.allocated_amount_paise INTO v_allocation
  FROM public.subscription_day_allocations a
  WHERE a.subscription_id=NEW.subscription_id AND a.delivery_date=NEW.delivery_date;
  IF NOT FOUND THEN RAISE EXCEPTION 'Prepaid subscription day allocation is missing' USING ERRCODE='23514'; END IF;
  SELECT EXISTS (SELECT 1 FROM public.subscription_package_cash_collections c WHERE c.subscription_id=NEW.subscription_id)
    INTO v_payment_captured;
  SELECT COALESCE(SUM(si.price_per_delivery_paise::bigint*si.quantity),0),
         COALESCE(MAX(si.delivery_fee_per_delivery_paise),0)
    INTO v_daily_subtotal,v_daily_fee FROM public.subscription_items si WHERE si.subscription_id=NEW.subscription_id;
  IF v_daily_subtotal+v_daily_fee<v_allocation OR v_daily_subtotal+v_daily_fee>2147483647 THEN
    RAISE EXCEPTION 'Prepaid day allocation is inconsistent with the frozen daily item price' USING ERRCODE='23514';
  END IF;
  NEW.subtotal_paise:=v_daily_subtotal::integer;
  NEW.delivery_fee_paise:=v_daily_fee;
  NEW.total_paise:=v_allocation;
  NEW.subscription_discount_paise:=(v_daily_subtotal+v_daily_fee-v_allocation)::integer;
  NEW.payment_method:='cod';
  NEW.payment_status:=CASE WHEN v_payment_captured THEN 'captured'::public.payment_status_enum
                           ELSE 'pending'::public.payment_status_enum END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.p6_4_apply_day_allocation_to_order() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_apply_day_allocation_to_order ON public.orders;
CREATE TRIGGER p6_4_apply_day_allocation_to_order
BEFORE INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.p6_4_apply_day_allocation_to_order();

CREATE OR REPLACE FUNCTION private.p6_4_suppress_daily_cod_payment()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  IF NEW.order_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.orders o JOIN public.subscriptions s ON s.id=o.subscription_id
    WHERE o.id=NEW.order_id AND o.order_type='subscription' AND s.billing_model='prepaid_package_cod'
  ) THEN
    RETURN NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.p6_4_suppress_daily_cod_payment() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_suppress_daily_cod_payment ON public.payments;
CREATE TRIGGER p6_4_suppress_daily_cod_payment
BEFORE INSERT ON public.payments
FOR EACH ROW EXECUTE FUNCTION private.p6_4_suppress_daily_cod_payment();

-- Keep allocation lifecycle synchronized with actual skip/cancel/delivery events.
CREATE OR REPLACE FUNCTION private.p6_4_sync_day_allocation_status()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_status text;
BEGIN
  IF NEW.status=OLD.status OR NEW.status NOT IN ('delivered','skipped') THEN RETURN NEW; END IF;
  SELECT s.billing_model INTO v_status FROM public.subscriptions s WHERE s.id=NEW.subscription_id;
  IF v_status='prepaid_package_cod' THEN
    UPDATE public.subscription_day_allocations
    SET status=CASE WHEN NEW.status='delivered' THEN 'delivered' ELSE 'cancelled' END,updated_at=now()
    WHERE subscription_id=NEW.subscription_id AND delivery_date=NEW.delivery_date
      AND status IN ('scheduled','cancelled');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.p6_4_sync_day_allocation_status() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_sync_day_allocation_status ON public.subscription_deliveries;
CREATE TRIGGER p6_4_sync_day_allocation_status
AFTER UPDATE OF status ON public.subscription_deliveries
FOR EACH ROW EXECUTE FUNCTION private.p6_4_sync_day_allocation_status();

CREATE OR REPLACE FUNCTION private.p6_4_mark_skipped_allocation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
BEGIN
  UPDATE public.subscription_day_allocations a
  SET status='cancelled',updated_at=now()
  FROM public.subscriptions s
  WHERE a.subscription_id=NEW.subscription_id AND a.delivery_date=NEW.skip_date
    AND s.id=a.subscription_id AND s.billing_model='prepaid_package_cod'
    AND a.status='scheduled';
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.p6_4_mark_skipped_allocation() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_mark_skipped_allocation ON public.subscription_skip_records;
CREATE TRIGGER p6_4_mark_skipped_allocation
AFTER INSERT ON public.subscription_skip_records
FOR EACH ROW EXECUTE FUNCTION private.p6_4_mark_skipped_allocation();

CREATE OR REPLACE FUNCTION private.p6_4_cancel_remaining_allocations()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_local_time time := (now() AT TIME ZONE 'Asia/Kolkata')::time;
  v_cutoff time;
BEGIN
  IF NEW.status='cancelled' AND OLD.status IS DISTINCT FROM NEW.status
     AND NEW.billing_model='prepaid_package_cod' THEN
    SELECT ds.cancellation_deadline_time INTO v_cutoff
    FROM public.delivery_slots ds WHERE ds.id=NEW.delivery_slot_id;
    UPDATE public.subscription_day_allocations a
    SET status='cancelled',updated_at=now()
    WHERE a.subscription_id=NEW.id AND a.status='scheduled'
      AND (
        a.delivery_date>v_today
        OR (a.delivery_date=v_today AND v_cutoff IS NOT NULL AND v_local_time<v_cutoff)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.subscription_deliveries d
        WHERE d.subscription_id=NEW.id AND d.delivery_date=a.delivery_date
          AND d.status IN ('assigned','out_for_delivery','delivered')
      );
  END IF;
  RETURN NEW;
END;
$;
REVOKE ALL ON FUNCTION private.p6_4_cancel_remaining_allocations() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_cancel_remaining_allocations ON public.subscriptions;
CREATE TRIGGER p6_4_cancel_remaining_allocations
AFTER UPDATE OF status ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION private.p6_4_cancel_remaining_allocations();

-- Primary Admin records the full package amount once, only after a real first delivery.
CREATE OR REPLACE FUNCTION private.record_primary_admin_subscription_package_collection(
  p_subscription_id uuid,p_idempotency_key uuid,p_receipt_reference text DEFAULT NULL,p_collection_notes text DEFAULT NULL
)
RETURNS TABLE(collection_id uuid,subscription_id uuid,amount_collected_paise integer,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor uuid:=auth.uid(); v_sub public.subscriptions%ROWTYPE; v_payment public.payments%ROWTYPE;
  v_existing public.subscription_package_cash_collections%ROWTYPE; v_collection uuid;
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;
  IF p_subscription_id IS NULL OR p_idempotency_key IS NULL
     OR (p_receipt_reference IS NOT NULL AND length(p_receipt_reference)>120)
     OR (p_collection_notes IS NOT NULL AND length(p_collection_notes)>500) THEN
    RAISE EXCEPTION 'Valid subscription, idempotency key and collection details are required' USING ERRCODE='22023';
  END IF;
  SELECT s.* INTO v_sub FROM public.subscriptions s WHERE s.id=p_subscription_id FOR UPDATE;
  IF NOT FOUND OR v_sub.billing_model<>'prepaid_package_cod' THEN
    RAISE EXCEPTION 'Prepaid COD subscription not found' USING ERRCODE='P0002';
  END IF;
  SELECT c.* INTO v_existing FROM public.subscription_package_cash_collections c
  WHERE c.subscription_id=v_sub.id OR c.idempotency_key=p_idempotency_key FOR UPDATE;
  IF FOUND THEN
    IF v_existing.subscription_id<>v_sub.id OR v_existing.idempotency_key<>p_idempotency_key THEN
      RAISE EXCEPTION 'Collection idempotency key conflicts with an existing package collection' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_sub.id,v_existing.amount_collected_paise,true; RETURN;
  END IF;
  SELECT p.* INTO v_payment FROM public.payments p
  WHERE p.subscription_id=v_sub.id AND p.order_id IS NULL AND p.gateway='cod' AND p.method='cod'
  FOR UPDATE;
  IF NOT FOUND OR v_payment.status<>'pending' OR v_payment.amount_paise<>v_sub.total_paise THEN
    RAISE EXCEPTION 'A matching unpaid full-package COD payment is required' USING ERRCODE='23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.subscription_deliveries d
    WHERE d.subscription_id=v_sub.id AND d.status IN ('out_for_delivery','delivered')
      AND NOT EXISTS (
        SELECT 1 FROM public.subscription_deliveries prior
        WHERE prior.subscription_id=d.subscription_id
          AND prior.delivery_date<d.delivery_date
          AND prior.status IN ('out_for_delivery','delivered')
      )
  ) THEN
    RAISE EXCEPTION 'Package cash can be recorded only at the first actual delivery' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.subscription_package_cash_collections(
    subscription_id,payment_id,amount_collected_paise,recorded_by_admin_id,idempotency_key,receipt_reference,collection_notes
  ) VALUES(v_sub.id,v_payment.id,v_payment.amount_paise,v_actor,p_idempotency_key,p_receipt_reference,p_collection_notes)
  RETURNING id INTO v_collection;
  UPDATE public.payments SET status='captured',updated_at=now() WHERE id=v_payment.id;
  UPDATE public.orders AS o SET payment_status='captured'::public.payment_status_enum,updated_at=now()
  WHERE o.subscription_id=v_sub.id AND o.order_type='subscription' AND o.payment_method='cod'
    AND o.payment_status='pending'::public.payment_status_enum;
  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.package_cod.collected','subscriptions',v_sub.id::text,
    jsonb_build_object('payment_status','pending'),
    jsonb_build_object('payment_status','captured','amount_paise',v_payment.amount_paise,'collection_id',v_collection));
  RETURN QUERY SELECT v_collection,v_sub.id,v_payment.amount_paise,false;
END;
$$;
REVOKE ALL ON FUNCTION private.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.record_primary_admin_subscription_package_collection(
  p_subscription_id uuid,p_idempotency_key uuid,p_receipt_reference text DEFAULT NULL,p_collection_notes text DEFAULT NULL
)
RETURNS TABLE(collection_id uuid,subscription_id uuid,amount_collected_paise integer,was_replayed boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=''
AS $$ SELECT * FROM private.record_primary_admin_subscription_package_collection(
  p_subscription_id,p_idempotency_key,p_receipt_reference,p_collection_notes
); $$;
REVOKE ALL ON FUNCTION public.record_primary_admin_subscription_package_collection(uuid,uuid,text,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.record_primary_admin_subscription_package_collection(uuid,uuid,text,text) TO authenticated;

-- Customer requests an amount against cancelled/undelivered days. Pending requests reserve
-- those exact paise so concurrent requests cannot exceed unused package value.
CREATE OR REPLACE FUNCTION private.request_subscription_refund(
  p_subscription_id uuid,p_amount_paise integer,p_customer_reason text,p_idempotency_key uuid
)
RETURNS TABLE(refund_request_id uuid,status text,eligible_amount_paise integer,requested_amount_paise integer,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor uuid:=auth.uid(); v_sub public.subscriptions%ROWTYPE; v_existing public.subscription_refund_requests%ROWTYPE;
  v_day public.subscription_day_allocations%ROWTYPE; v_available integer; v_eligible bigint:=0; v_remaining integer;
  v_reserved bigint; v_request uuid; v_amount integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_subscription_id IS NULL OR p_amount_paise IS NULL OR p_amount_paise<=0
     OR p_idempotency_key IS NULL OR (p_customer_reason IS NOT NULL AND length(p_customer_reason)>300) THEN
    RAISE EXCEPTION 'A positive refund amount and idempotency key are required' USING ERRCODE='22023';
  END IF;
  SELECT s.* INTO v_sub FROM public.subscriptions s
  WHERE s.id=p_subscription_id AND s.customer_id=v_actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Subscription not found' USING ERRCODE='P0002'; END IF;
  SELECT r.* INTO v_existing FROM public.subscription_refund_requests r
  WHERE r.customer_id=v_actor AND r.idempotency_key=p_idempotency_key;
  IF FOUND THEN
    IF v_existing.subscription_id<>v_sub.id OR v_existing.requested_amount_paise<>p_amount_paise THEN
      RAISE EXCEPTION 'Refund idempotency key conflicts with another request' USING ERRCODE='23505';
    END IF;
    RETURN QUERY SELECT v_existing.id,v_existing.status,v_existing.eligible_amount_paise,v_existing.requested_amount_paise,true;
    RETURN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.subscription_package_cash_collections c WHERE c.subscription_id=v_sub.id) THEN
    RAISE EXCEPTION 'No verified package cash collection exists; unpaid subscriptions are not refundable' USING ERRCODE='23514';
  END IF;
  FOR v_day IN
    SELECT a.* FROM public.subscription_day_allocations a
    WHERE a.subscription_id=v_sub.id
      AND (a.status IN ('cancelled','partially_refunded') OR EXISTS (SELECT 1 FROM public.subscription_skip_records sr
        WHERE sr.subscription_id=a.subscription_id AND sr.skip_date=a.delivery_date))
    ORDER BY a.delivery_date,a.id
    FOR UPDATE
  LOOP
    SELECT COALESCE(SUM(rd.allocated_refund_paise),0)::bigint INTO v_reserved
    FROM public.subscription_refund_request_days rd
    JOIN public.subscription_refund_requests rr ON rr.id=rd.refund_request_id
    WHERE rd.day_allocation_id=v_day.id AND rr.status='pending';
    v_available:=greatest(0,v_day.allocated_amount_paise-v_day.refunded_amount_paise-v_reserved::integer);
    v_eligible:=v_eligible+v_available;
  END LOOP;
  IF v_eligible>2147483647 OR p_amount_paise>v_eligible THEN
    RAISE EXCEPTION 'Requested refund exceeds eligible unused package allocation' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.subscription_refund_requests(
    subscription_id,payment_id,customer_id,requested_amount_paise,eligible_amount_paise,
    customer_reason,idempotency_key,status
  ) SELECT v_sub.id,p.id,v_actor,p_amount_paise,v_eligible::integer,p_customer_reason,p_idempotency_key,'pending'
    FROM public.payments p WHERE p.subscription_id=v_sub.id AND p.order_id IS NULL AND p.gateway='cod' AND p.method='cod'
    ORDER BY p.created_at LIMIT 1
  RETURNING id INTO v_request;
  IF v_request IS NULL THEN RAISE EXCEPTION 'Package payment record is missing' USING ERRCODE='23514'; END IF;
  v_remaining:=p_amount_paise;
  FOR v_day IN
    SELECT a.* FROM public.subscription_day_allocations a
    WHERE a.subscription_id=v_sub.id
      AND (a.status IN ('cancelled','partially_refunded') OR EXISTS (SELECT 1 FROM public.subscription_skip_records sr
        WHERE sr.subscription_id=a.subscription_id AND sr.skip_date=a.delivery_date))
    ORDER BY a.delivery_date,a.id
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining=0;
    SELECT COALESCE(SUM(rd.allocated_refund_paise),0)::bigint INTO v_reserved
    FROM public.subscription_refund_request_days rd
    JOIN public.subscription_refund_requests rr ON rr.id=rd.refund_request_id
    WHERE rd.day_allocation_id=v_day.id AND rr.status='pending';
    v_available:=greatest(0,v_day.allocated_amount_paise-v_day.refunded_amount_paise-v_reserved::integer);
    v_amount:=least(v_available,v_remaining);
    IF v_amount>0 THEN
      INSERT INTO public.subscription_refund_request_days(refund_request_id,day_allocation_id,allocated_refund_paise)
      VALUES(v_request,v_day.id,v_amount);
      v_remaining:=v_remaining-v_amount;
    END IF;
  END LOOP;
  IF v_remaining<>0 THEN RAISE EXCEPTION 'Refund eligibility changed during request; retry' USING ERRCODE='40001'; END IF;
  RETURN QUERY SELECT v_request,'pending'::text,v_eligible::integer,p_amount_paise,false;
END;
$$;
REVOKE ALL ON FUNCTION private.request_subscription_refund(uuid,integer,text,uuid)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.request_subscription_refund(
  p_subscription_id uuid,p_amount_paise integer,p_customer_reason text,p_idempotency_key uuid
)
RETURNS TABLE(refund_request_id uuid,status text,eligible_amount_paise integer,requested_amount_paise integer,was_replayed boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=''
AS $$ SELECT * FROM private.request_subscription_refund(p_subscription_id,p_amount_paise,p_customer_reason,p_idempotency_key); $$;
REVOKE ALL ON FUNCTION public.request_subscription_refund(uuid,integer,text,uuid) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.request_subscription_refund(uuid,integer,text,uuid) TO authenticated;

-- Primary Admin is the sole reviewer. Approval and wallet credit are one transaction.
CREATE OR REPLACE FUNCTION private.review_subscription_refund(
  p_refund_request_id uuid,p_decision text,p_decision_reason text
)
RETURNS TABLE(refund_request_id uuid,status text,wallet_balance_paise bigint,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_actor uuid:=auth.uid(); v_req public.subscription_refund_requests%ROWTYPE;
  v_wallet public.customer_wallet_accounts%ROWTYPE; v_tx uuid; v_balance bigint;
  v_day record; v_payment public.payments%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT private.is_admin_or_owner() THEN RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501'; END IF;
  IF p_refund_request_id IS NULL OR p_decision NOT IN ('approve','reject')
     OR p_decision_reason IS NULL OR length(btrim(p_decision_reason)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Valid decision and reason are required' USING ERRCODE='22023';
  END IF;
  SELECT r.* INTO v_req FROM public.subscription_refund_requests r WHERE r.id=p_refund_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund request not found' USING ERRCODE='P0002'; END IF;
  IF v_req.status<>'pending' THEN
    IF v_req.status='approved' AND p_decision='approve' THEN
      SELECT w.balance_paise INTO v_balance FROM public.customer_wallet_accounts w WHERE w.customer_id=v_req.customer_id;
      RETURN QUERY SELECT v_req.id,v_req.status,COALESCE(v_balance,0),true; RETURN;
    END IF;
    IF v_req.status='rejected' AND p_decision='reject' THEN
      RETURN QUERY SELECT v_req.id,v_req.status,0::bigint,true; RETURN;
    END IF;
    RAISE EXCEPTION 'Refund request has already been decided' USING ERRCODE='23514';
  END IF;
  IF p_decision='reject' THEN
    UPDATE public.subscription_refund_requests SET status='rejected',reviewed_by_admin_id=v_actor,
      reviewed_at=now(),decision_reason=btrim(p_decision_reason),updated_at=now()
    WHERE id=v_req.id;
    RETURN QUERY SELECT v_req.id,'rejected'::text,0::bigint,false; RETURN;
  END IF;
  SELECT p.* INTO v_payment FROM public.payments p
  WHERE p.id=v_req.payment_id AND p.subscription_id=v_req.subscription_id AND p.order_id IS NULL
    AND p.status='captured' AND p.gateway='cod' AND p.method='cod' FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.subscription_package_cash_collections c
    WHERE c.subscription_id=v_req.subscription_id AND c.payment_id=v_req.payment_id
      AND c.amount_collected_paise=v_payment.amount_paise) THEN
    RAISE EXCEPTION 'Refund can be approved only against verified full-package cash already collected' USING ERRCODE='23514';
  END IF;
  INSERT INTO public.customer_wallet_accounts(customer_id,balance_paise)
  VALUES(v_req.customer_id,0) ON CONFLICT(customer_id) DO NOTHING;
  SELECT w.* INTO v_wallet FROM public.customer_wallet_accounts w WHERE w.customer_id=v_req.customer_id FOR UPDATE;
  INSERT INTO public.customer_wallet_transactions(
    wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description
  ) VALUES(v_wallet.id,v_req.customer_id,'credit',v_req.requested_amount_paise,
    'subscription_refund',v_req.id,v_req.id,'Approved subscription refund '||v_req.id::text)
  RETURNING id INTO v_tx;
  UPDATE public.customer_wallet_accounts SET balance_paise=balance_paise+v_req.requested_amount_paise,updated_at=now()
  WHERE id=v_wallet.id RETURNING balance_paise INTO v_balance;
  FOR v_day IN
    SELECT a.id,rd.allocated_refund_paise FROM public.subscription_refund_request_days rd
    JOIN public.subscription_day_allocations a ON a.id=rd.day_allocation_id
    WHERE rd.refund_request_id=v_req.id ORDER BY a.delivery_date,a.id
  LOOP
    UPDATE public.subscription_day_allocations SET refunded_amount_paise=refunded_amount_paise+v_day.allocated_refund_paise,
      status=CASE WHEN refunded_amount_paise+v_day.allocated_refund_paise=allocated_amount_paise
        THEN 'refunded' ELSE 'partially_refunded' END,updated_at=now()
    WHERE id=v_day.id;
  END LOOP;
  UPDATE public.subscription_refund_requests SET status='approved',reviewed_by_admin_id=v_actor,
    reviewed_at=now(),decision_reason=btrim(p_decision_reason),wallet_transaction_id=v_tx,updated_at=now()
  WHERE id=v_req.id;
  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.refund.approved','subscription_refund_requests',v_req.id::text,
    jsonb_build_object('status','pending'),
    jsonb_build_object('status','approved','amount_paise',v_req.requested_amount_paise,'wallet_transaction_id',v_tx));
  RETURN QUERY SELECT v_req.id,'approved'::text,v_balance,false;
END;
$$;
REVOKE ALL ON FUNCTION private.review_subscription_refund(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.review_subscription_refund(
  p_refund_request_id uuid,p_decision text,p_decision_reason text
)
RETURNS TABLE(refund_request_id uuid,status text,wallet_balance_paise bigint,was_replayed boolean)
LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path=''
AS $$ SELECT * FROM private.review_subscription_refund(p_refund_request_id,p_decision,p_decision_reason); $$;
REVOKE ALL ON FUNCTION public.review_subscription_refund(uuid,text,text) FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.review_subscription_refund(uuid,text,text) TO authenticated;

-- Expose collection records to Primary Admin only; customers read their own request/day details.
DROP POLICY IF EXISTS p6_4_subscription_package_cash_admin_select ON public.subscription_package_cash_collections;
CREATE POLICY p6_4_subscription_package_cash_admin_select
ON public.subscription_package_cash_collections FOR SELECT TO authenticated
USING ((SELECT private.is_admin_or_owner()));


-- Restore wallet value if a wallet-assisted one-time COD order is cancelled before delivery.
CREATE OR REPLACE FUNCTION private.p6_4_restore_wallet_on_cancelled_order()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_wallet public.customer_wallet_accounts%ROWTYPE;
BEGIN
  IF NEW.status<>'cancelled' OR OLD.status IS NOT DISTINCT FROM NEW.status
     OR NEW.wallet_applied_paise<=0 THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM public.customer_wallet_transactions t
    WHERE t.source_type='order_payment' AND t.source_id=NEW.id AND t.direction='credit') THEN
    RETURN NEW;
  END IF;
  SELECT w.* INTO v_wallet FROM public.customer_wallet_accounts w
  WHERE w.customer_id=NEW.customer_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Wallet account is missing for cancelled wallet-paid order' USING ERRCODE='23514'; END IF;
  INSERT INTO public.customer_wallet_transactions(
    wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description
  ) VALUES(v_wallet.id,NEW.customer_id,'credit',NEW.wallet_applied_paise,'order_payment',NEW.id,
    gen_random_uuid(),'Wallet restored after cancellation of Dairybuy order '||NEW.order_number);
  UPDATE public.customer_wallet_accounts SET balance_paise=balance_paise+NEW.wallet_applied_paise,updated_at=now()
  WHERE id=v_wallet.id;
  IF NEW.payment_status='captured' AND NEW.total_paise=0 THEN
    UPDATE public.payments SET status='refunded',updated_at=now()
    WHERE order_id=NEW.id AND status='captured' AND amount_paise=0;
    UPDATE public.orders SET payment_status='refunded'::public.payment_status_enum
    WHERE id=NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.p6_4_restore_wallet_on_cancelled_order() FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_restore_wallet_on_cancelled_order ON public.orders;
CREATE TRIGGER p6_4_restore_wallet_on_cancelled_order
AFTER UPDATE OF status ON public.orders
FOR EACH ROW EXECUTE FUNCTION private.p6_4_restore_wallet_on_cancelled_order();

-- Permit cancellation of fully wallet-paid orders through the existing safe COD
-- cancellation path; any wallet portion is restored by the trigger above.
CREATE OR REPLACE FUNCTION private.cancel_customer_cod_order(p_order_id uuid)
RETURNS TABLE(order_id uuid,resulting_status public.order_status_enum,was_already_cancelled boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $$
DECLARE v_customer uuid:=auth.uid(); v_order public.orders%ROWTYPE; v_slot public.delivery_slots%ROWTYPE;
  v_local timestamp without time zone; v_inventory record; v_reserved integer;
BEGIN
  IF v_customer IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501'; END IF;
  IF p_order_id IS NULL THEN RAISE EXCEPTION 'Order ID is required' USING ERRCODE='22023'; END IF;
  SELECT o.* INTO v_order FROM public.orders o WHERE o.id=p_order_id AND o.customer_id=v_customer FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found' USING ERRCODE='P0002'; END IF;
  IF v_order.status='cancelled' THEN RETURN QUERY SELECT v_order.id,v_order.status,true; RETURN; END IF;
  IF v_order.order_type<>'one_time' OR v_order.payment_method<>'cod'
     OR NOT (
       v_order.payment_status='pending'::public.payment_status_enum
       OR (v_order.payment_status='captured'::public.payment_status_enum
           AND v_order.wallet_applied_paise>0 AND v_order.total_paise=0)
     ) THEN
    RAISE EXCEPTION 'Only unpaid COD orders or fully wallet-paid COD orders can be cancelled here' USING ERRCODE='23514';
  END IF;
  IF v_order.status NOT IN ('pending_confirmation','confirmed','processing') THEN
    RAISE EXCEPTION 'This order can no longer be cancelled' USING ERRCODE='23514';
  END IF;
  IF v_order.delivery_date IS NULL THEN RAISE EXCEPTION 'Order delivery date is unavailable' USING ERRCODE='23514'; END IF;
  SELECT ds.* INTO v_slot FROM public.delivery_slots ds WHERE ds.id=v_order.delivery_slot_id;
  IF NOT FOUND OR v_slot.cancellation_deadline_time IS NULL THEN
    RAISE EXCEPTION 'Order cancellation deadline is not configured' USING ERRCODE='23514';
  END IF;
  v_local:=now() AT TIME ZONE 'Asia/Kolkata';
  IF NOT private.is_customer_cod_cancellation_open(
    v_order.delivery_date,v_slot.cancellation_deadline_time,v_local
  ) THEN
    RAISE EXCEPTION 'The cancellation deadline for this delivery slot has passed' USING ERRCODE='23514';
  END IF;
  FOR v_inventory IN
    SELECT i.id,i.reserved_stock FROM public.inventory i
    WHERE i.id IN (SELECT DISTINCT im.inventory_id FROM public.inventory_movements im
      WHERE im.reference_id=p_order_id::text AND im.movement_type IN ('order_reservation','order_reservation_release'))
    ORDER BY i.id FOR UPDATE
  LOOP
    SELECT COALESCE(SUM(im.change_amount),0)::integer INTO v_reserved
    FROM public.inventory_movements im WHERE im.inventory_id=v_inventory.id AND im.reference_id=p_order_id::text
      AND im.movement_type IN ('order_reservation','order_reservation_release');
    IF v_reserved<0 OR v_inventory.reserved_stock<v_reserved THEN
      RAISE EXCEPTION 'Order inventory reservation is inconsistent; cancellation was not applied' USING ERRCODE='23514';
    END IF;
    IF v_reserved>0 THEN
      UPDATE public.inventory SET reserved_stock=reserved_stock-v_reserved,updated_at=now() WHERE id=v_inventory.id;
      INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
      VALUES(v_inventory.id,-v_reserved,'order_reservation_release',p_order_id::text,
        'Customer cancellation: release reserved stock',v_customer);
    END IF;
  END LOOP;
  IF NOT EXISTS (SELECT 1 FROM public.inventory_movements im
    WHERE im.reference_id=p_order_id::text AND im.movement_type='order_reservation') THEN
    RAISE EXCEPTION 'Order inventory reservation is missing; cancellation was not applied' USING ERRCODE='23514';
  END IF;
  UPDATE public.orders SET status='cancelled',updated_at=now() WHERE id=p_order_id AND customer_id=v_customer;
  INSERT INTO public.order_status_history(order_id,from_status,to_status,changed_by,note)
  VALUES(p_order_id,v_order.status,'cancelled',v_customer,'Customer cancelled before delivery-slot deadline');
  RETURN QUERY SELECT p_order_id,'cancelled'::public.order_status_enum,false;
END;
$$;
REVOKE ALL ON FUNCTION private.cancel_customer_cod_order(uuid) FROM PUBLIC,anon,authenticated,service_role;


-- Fully wallet-paid orders have no COD cash due and are excluded from cash closeout counts.
DO $migration$
DECLARE v_definition text;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.get_admin_cod_closeout_summary(date,date,uuid,uuid)'::pg_catalog.regprocedure
  ) INTO v_definition;
  IF pg_catalog.strpos(v_definition,'AND o.total_paise > 0')=0 THEN
    IF pg_catalog.strpos(v_definition,'    AND o.status = ''delivered''')=0 THEN
      RAISE EXCEPTION 'P6.3 COD closeout delivered-order filter anchor missing';
    END IF;
    v_definition:=pg_catalog.replace(v_definition,
      '    AND o.status = ''delivered''',
      '    AND o.status = ''delivered'''||chr(10)||'    AND o.total_paise > 0');
    EXECUTE v_definition;
  END IF;
END;
$migration$;


-- Once the first real prepaid delivery has started, the scheduler must not
-- generate another day until Primary Admin has recorded the full package cash.
-- After that verified collection, captured package payments remain eligible.
DO $migration$
DECLARE
  v_definition text;
  v_pattern text:='AND p\.gateway=''cod''[[:space:]]+AND p\.method=''cod''[[:space:]]+AND p\.status=''pending''';
  v_new text:='AND p.gateway=''cod'' AND p.method=''cod'' AND ('||
    '(s.billing_model <> ''prepaid_package_cod'' AND p.status=''pending'') OR '||
    '(s.billing_model=''prepaid_package_cod'' AND ('||
      '(p.status=''pending'' AND NOT EXISTS (SELECT 1 FROM public.subscription_deliveries d '||
        'WHERE d.subscription_id=s.id AND d.status IN (''scheduled'',''out_for_delivery'',''delivered''))) OR '||
      '(p.status=''captured'' AND EXISTS (SELECT 1 FROM public.subscription_package_cash_collections c '||
        'WHERE c.subscription_id=s.id AND c.payment_id=p.id))'||
    ')))';
  v_count integer;
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.generate_subscription_deliveries(date)'::pg_catalog.regprocedure
  ) INTO v_definition;
  SELECT count(*) INTO v_count FROM pg_catalog.regexp_matches(v_definition,v_pattern,'g');
  IF v_count<>2 THEN
    RAISE EXCEPTION 'Expected two COD payment eligibility predicates in subscription scheduler; found %',v_count;
  END IF;
  v_definition:=pg_catalog.regexp_replace(v_definition,v_pattern,v_new,'g');
  EXECUTE v_definition;
END;
$migration$;


-- Full subscription cancellation must also release prepaid allocations for future dates
-- that have not yet been materialized as delivery rows by the scheduler.
CREATE OR REPLACE FUNCTION private.p6_4_mark_cancelled_subscription_allocations()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=''
AS $
DECLARE
  v_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  v_local_time time := (now() AT TIME ZONE 'Asia/Kolkata')::time;
  v_cutoff time;
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status
     AND NEW.status='cancelled'
     AND NEW.billing_model='prepaid_package_cod' THEN
    SELECT ds.cancellation_deadline_time INTO v_cutoff
    FROM public.delivery_slots ds WHERE ds.id=NEW.delivery_slot_id;

    UPDATE public.subscription_day_allocations a
    SET status='cancelled',updated_at=now()
    WHERE a.subscription_id=NEW.id
      AND a.status='scheduled'
      AND (
        a.delivery_date>v_today
        OR (
          a.delivery_date=v_today
          AND v_cutoff IS NOT NULL
          AND v_local_time<v_cutoff
        )
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.subscription_deliveries d
        WHERE d.subscription_id=NEW.id AND d.delivery_date=a.delivery_date
          AND d.status IN ('assigned','out_for_delivery','delivered')
      );
  END IF;
  RETURN NEW;
END;
$;
REVOKE ALL ON FUNCTION private.p6_4_mark_cancelled_subscription_allocations()
  FROM PUBLIC,anon,authenticated,service_role;
DROP TRIGGER IF EXISTS p6_4_mark_cancelled_subscription_allocations ON public.subscriptions;
CREATE TRIGGER p6_4_mark_cancelled_subscription_allocations
AFTER UPDATE OF status ON public.subscriptions
FOR EACH ROW EXECUTE FUNCTION private.p6_4_mark_cancelled_subscription_allocations();


-- Owner-confirmed 30-day package discount is ₹80 (8,000 paise), applied once
-- to the whole package, not once per delivery.
DO $migration$
DECLARE
  v_definition text;
  v_old text:='IF p_plan_type=''30_day'' THEN v_discount:=6000; END IF;';
  v_new text:='IF p_plan_type=''30_day'' THEN v_discount:=8000; END IF;';
BEGIN
  SELECT pg_catalog.pg_get_functiondef(
    'private.build_subscription_quote(uuid,uuid,date,public.subscription_plan_enum,jsonb)'::pg_catalog.regprocedure
  ) INTO v_definition;
  IF pg_catalog.strpos(v_definition,v_new)>0 THEN
    RETURN;
  END IF;
  IF pg_catalog.strpos(v_definition,v_old)=0 THEN
    RAISE EXCEPTION 'P6.4 expected the existing 30-day subscription discount expression';
  END IF;
  v_definition:=pg_catalog.replace(v_definition,v_old,v_new);
  EXECUTE v_definition;
END;
$migration$;

COMMIT;
