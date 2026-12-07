-- P6.4 follow-up: allow only the trusted wallet debit RPC to reduce an order's
-- remaining COD payable while preserving the immutable gross price/owner snapshot.
BEGIN;

CREATE OR REPLACE FUNCTION public.prevent_order_money_edits()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $guard$
DECLARE
  v_wallet_order_id text := current_setting('dairybuy.wallet_order_update', true);
BEGIN
  IF (
    NEW.subtotal_paise,
    NEW.delivery_fee_paise,
    NEW.total_paise,
    NEW.customer_id,
    NEW.order_number,
    NEW.wallet_applied_paise
  ) IS DISTINCT FROM (
    OLD.subtotal_paise,
    OLD.delivery_fee_paise,
    OLD.total_paise,
    OLD.customer_id,
    OLD.order_number,
    OLD.wallet_applied_paise
  ) AND COALESCE(auth.role(), 'service_role') <> 'service_role' THEN
    IF current_user <> 'postgres'
       OR v_wallet_order_id IS DISTINCT FROM OLD.id::text
       OR NEW.subtotal_paise IS DISTINCT FROM OLD.subtotal_paise
       OR NEW.delivery_fee_paise IS DISTINCT FROM OLD.delivery_fee_paise
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.order_number IS DISTINCT FROM OLD.order_number
       OR NEW.wallet_applied_paise <= OLD.wallet_applied_paise
       OR NEW.total_paise IS DISTINCT FROM
          OLD.total_paise - (NEW.wallet_applied_paise - OLD.wallet_applied_paise)
    THEN
      RAISE EXCEPTION 'Order amounts and ownership are immutable'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  RETURN NEW;
END;
$guard$;

CREATE OR REPLACE FUNCTION private.apply_customer_wallet_to_cod_order(p_order_id uuid)
RETURNS TABLE(order_id uuid,wallet_applied_paise integer,remaining_cod_paise integer,was_replayed boolean)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $wallet_apply$
DECLARE
  v_actor uuid := auth.uid();
  v_order public.orders%ROWTYPE;
  v_wallet public.customer_wallet_accounts%ROWTYPE;
  v_existing public.customer_wallet_transactions%ROWTYPE;
  v_apply integer;
  v_remaining integer;
  v_payment public.payments%ROWTYPE;
  v_previous_marker text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE='42501';
  END IF;

  SELECT o.* INTO v_order
  FROM public.orders o
  WHERE o.id=p_order_id AND o.customer_id=v_actor
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found' USING ERRCODE='P0002'; END IF;

  IF v_order.order_type<>'one_time' OR v_order.payment_method<>'cod' THEN
    RAISE EXCEPTION 'Wallet can currently be used only on one-time COD orders' USING ERRCODE='23514';
  END IF;

  SELECT t.* INTO v_existing
  FROM public.customer_wallet_transactions t
  WHERE t.source_type='order_payment' AND t.source_id=v_order.id AND t.direction='debit'
  FOR UPDATE;
  IF FOUND THEN
    RETURN QUERY SELECT v_order.id,v_order.wallet_applied_paise,v_order.total_paise,true;
    RETURN;
  END IF;

  IF v_order.status NOT IN ('pending_confirmation','confirmed')
     OR v_order.payment_status<>'pending'::public.payment_status_enum
     OR v_order.wallet_applied_paise<>0 THEN
    RAISE EXCEPTION 'This order is no longer eligible for wallet application' USING ERRCODE='23514';
  END IF;

  SELECT p.* INTO v_payment
  FROM public.payments p
  WHERE p.order_id=v_order.id AND p.gateway='cod' AND p.method='cod' AND p.status='pending'
  FOR UPDATE;
  IF NOT FOUND OR v_payment.amount_paise<>v_order.total_paise THEN
    RAISE EXCEPTION 'Matching unpaid COD payment is required before wallet application' USING ERRCODE='23514';
  END IF;

  SELECT w.* INTO v_wallet
  FROM public.customer_wallet_accounts w
  WHERE w.customer_id=v_actor
  FOR UPDATE;
  IF NOT FOUND OR v_wallet.balance_paise<=0 THEN
    RETURN QUERY SELECT v_order.id,0,v_order.total_paise,false;
    RETURN;
  END IF;

  v_apply := least(v_wallet.balance_paise,v_order.total_paise)::integer;
  v_remaining := v_order.total_paise-v_apply;

  INSERT INTO public.customer_wallet_transactions(
    wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description
  ) VALUES(
    v_wallet.id,v_actor,'debit',v_apply,'order_payment',v_order.id,v_order.id,
    'Wallet applied to Dairybuy order '||v_order.order_number
  );

  UPDATE public.customer_wallet_accounts
  SET balance_paise=balance_paise-v_apply,updated_at=now()
  WHERE id=v_wallet.id;

  -- The marker is transaction-local and scoped to this exact order. The trigger
  -- still enforces unchanged gross subtotal, delivery fee, owner and order number.
  v_previous_marker := current_setting('dairybuy.wallet_order_update', true);
  PERFORM set_config('dairybuy.wallet_order_update',v_order.id::text,true);
  UPDATE public.orders
  SET wallet_applied_paise=v_apply,total_paise=v_remaining,
      payment_status=CASE WHEN v_remaining=0 THEN 'captured'::public.payment_status_enum
                          ELSE 'pending'::public.payment_status_enum END,
      updated_at=now()
  WHERE id=v_order.id;
  PERFORM set_config('dairybuy.wallet_order_update',COALESCE(v_previous_marker,''),true);

  UPDATE public.payments
  SET amount_paise=CASE WHEN v_remaining=0 THEN v_apply ELSE v_remaining END,
      gateway=CASE WHEN v_remaining=0 THEN 'wallet' ELSE 'cod' END,
      method=CASE WHEN v_remaining=0 THEN 'wallet' ELSE 'cod' END,
      status=CASE WHEN v_remaining=0 THEN 'captured'::public.payment_status_enum ELSE 'pending'::public.payment_status_enum END,
      updated_at=now()
  WHERE id=v_payment.id;

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(
    v_actor,'wallet.applied_to_order','orders',v_order.id::text,
    jsonb_build_object('total_paise',v_order.total_paise,'wallet_applied_paise',0),
    jsonb_build_object('total_paise',v_remaining,'wallet_applied_paise',v_apply)
  );

  RETURN QUERY SELECT v_order.id,v_apply,v_remaining,false;
END;
$wallet_apply$;

REVOKE ALL ON FUNCTION private.apply_customer_wallet_to_cod_order(uuid)
  FROM PUBLIC,anon,authenticated,service_role;

COMMIT;
