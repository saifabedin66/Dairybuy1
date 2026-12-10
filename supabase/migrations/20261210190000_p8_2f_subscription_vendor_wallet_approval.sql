-- P8.2-F: Primary Admin approval atomically credits the non-withdrawable wallet and activates the vendor change.
BEGIN;

CREATE OR REPLACE FUNCTION private.review_subscription_vendor_change_settlement(
  p_settlement_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS TABLE(
  settlement_id uuid,
  settlement_status text,
  wallet_transaction_id uuid,
  vendor_change_id uuid,
  amount_paise bigint,
  was_replayed boolean
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_decision text:=pg_catalog.lower(pg_catalog.btrim(p_decision));
  v_reason text:=NULLIF(pg_catalog.btrim(p_reason),'');
  v_settlement public.subscription_vendor_change_settlements%ROWTYPE;
  v_wallet public.customer_wallet_accounts%ROWTYPE;
  v_transaction public.customer_wallet_transactions%ROWTYPE;
  v_transaction_id uuid;
  v_change_id uuid;
  v_amount bigint;
BEGIN
  IF v_actor IS NULL OR NOT private.is_primary_admin() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;
  IF p_settlement_id IS NULL OR v_decision NOT IN ('approve','reject')
     OR (p_reason IS NOT NULL AND pg_catalog.length(p_reason)>500)
     OR (v_decision='reject' AND (v_reason IS NULL OR pg_catalog.length(v_reason)<5)) THEN
    RAISE EXCEPTION 'Valid settlement decision and review reason are required' USING ERRCODE='22023';
  END IF;

  SELECT s.* INTO v_settlement
  FROM public.subscription_vendor_change_settlements s
  WHERE s.id=p_settlement_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vendor-change settlement not found' USING ERRCODE='P0002'; END IF;
  IF v_settlement.settlement_direction<>'wallet_credit' OR v_settlement.total_difference_paise>=0 THEN
    RAISE EXCEPTION 'Only lower-price wallet-credit settlements require Primary Admin review' USING ERRCODE='23514';
  END IF;

  IF v_settlement.status IN ('activated','rejected') THEN
    IF v_settlement.reviewed_by_admin_id=v_actor
       AND v_settlement.status=(CASE WHEN v_decision='approve' THEN 'activated' ELSE 'rejected' END)
       AND v_settlement.decision_reason IS NOT DISTINCT FROM v_reason THEN
      RETURN QUERY SELECT v_settlement.id,v_settlement.status,v_settlement.wallet_transaction_id,
        v_settlement.vendor_change_id,pg_catalog.abs(v_settlement.total_difference_paise),true;
      RETURN;
    END IF;
    RAISE EXCEPTION 'Vendor-change settlement has already been reviewed' USING ERRCODE='23505';
  END IF;
  IF v_settlement.status<>'pending_admin_approval' THEN
    RAISE EXCEPTION 'Only pending wallet-credit settlements can be reviewed' USING ERRCODE='23514';
  END IF;

  v_amount:=pg_catalog.abs(v_settlement.total_difference_paise);
  IF v_decision='reject' THEN
    UPDATE public.subscription_vendor_change_settlements
    SET status='rejected',reviewed_by_admin_id=v_actor,reviewed_at=pg_catalog.now(),
        decision_reason=v_reason,updated_at=pg_catalog.now()
    WHERE id=v_settlement.id;

    INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
    VALUES(v_actor,'subscription.vendor_change.wallet_credit_rejected',
      'subscription_vendor_change_settlements',v_settlement.id::text,
      pg_catalog.jsonb_build_object('status','pending_admin_approval','amount_paise',v_amount),
      pg_catalog.jsonb_build_object('status','rejected','reason',v_reason));

    RETURN QUERY SELECT v_settlement.id,'rejected'::text,NULL::uuid,NULL::uuid,v_amount,false;
    RETURN;
  END IF;

  INSERT INTO public.customer_wallet_accounts(customer_id,balance_paise)
  VALUES(v_settlement.customer_id,0)
  ON CONFLICT (customer_id) DO NOTHING;

  SELECT w.* INTO v_wallet
  FROM public.customer_wallet_accounts w
  WHERE w.customer_id=v_settlement.customer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Customer wallet account could not be initialized' USING ERRCODE='23514';
  END IF;

  SELECT t.* INTO v_transaction
  FROM public.customer_wallet_transactions t
  WHERE t.source_type='subscription_vendor_change'
    AND t.source_id=v_settlement.id
  FOR UPDATE;
  IF FOUND THEN
    IF v_transaction.customer_id<>v_settlement.customer_id
       OR v_transaction.wallet_account_id<>v_wallet.id
       OR v_transaction.direction<>'credit'
       OR v_transaction.amount_paise<>v_amount
       OR v_transaction.idempotency_key<>v_settlement.id THEN
      RAISE EXCEPTION 'Existing wallet transaction does not match the settlement snapshot' USING ERRCODE='23514';
    END IF;
    v_transaction_id:=v_transaction.id;
  ELSE
    INSERT INTO public.customer_wallet_transactions(
      wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description
    ) VALUES(
      v_wallet.id,v_settlement.customer_id,'credit',v_amount,
      'subscription_vendor_change',v_settlement.id,v_settlement.id,
      'Vendor repricing wallet credit for subscription '||v_settlement.subscription_id::text
    ) RETURNING id INTO v_transaction_id;

    UPDATE public.customer_wallet_accounts
    SET balance_paise=balance_paise+v_amount,updated_at=pg_catalog.now()
    WHERE id=v_wallet.id;
  END IF;

  UPDATE public.subscription_vendor_change_settlements
  SET status='approved',reviewed_by_admin_id=v_actor,reviewed_at=pg_catalog.now(),
      decision_reason=v_reason,wallet_transaction_id=v_transaction_id,updated_at=pg_catalog.now()
  WHERE id=v_settlement.id;

  v_change_id:=private.activate_subscription_vendor_change(
    v_settlement.id,v_settlement.subscription_id,v_settlement.subscription_item_id,
    v_settlement.new_vendor_id,v_settlement.effective_from,v_settlement.idempotency_key
  );

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.wallet_credit_approved',
    'subscription_vendor_change_settlements',v_settlement.id::text,
    pg_catalog.jsonb_build_object('status','pending_admin_approval'),
    pg_catalog.jsonb_build_object('status','activated','wallet_transaction_id',v_transaction_id,
      'vendor_change_id',v_change_id,'amount_paise',v_amount,'reason',v_reason));

  RETURN QUERY SELECT v_settlement.id,'activated'::text,v_transaction_id,v_change_id,v_amount,false;
END;
$function$;

REVOKE ALL ON FUNCTION private.review_subscription_vendor_change_settlement(uuid,text,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.review_subscription_vendor_change_settlement(
  p_settlement_id uuid,
  p_decision text,
  p_reason text DEFAULT NULL
)
RETURNS TABLE(
  settlement_id uuid,
  settlement_status text,
  wallet_transaction_id uuid,
  vendor_change_id uuid,
  amount_paise bigint,
  was_replayed boolean
)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.review_subscription_vendor_change_settlement(p_settlement_id,p_decision,p_reason);
$function$;

REVOKE ALL ON FUNCTION public.review_subscription_vendor_change_settlement(uuid,text,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.review_subscription_vendor_change_settlement(uuid,text,text)
  TO authenticated;


CREATE OR REPLACE FUNCTION private.cancel_subscription_vendor_change_settlement(
  p_settlement_id uuid,
  p_reason text
)
RETURNS TABLE(settlement_id uuid,status text,was_replayed boolean)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_actor uuid:=auth.uid();
  v_settlement public.subscription_vendor_change_settlements%ROWTYPE;
  v_collection public.subscription_vendor_change_collections%ROWTYPE;
  v_reason text:=NULLIF(pg_catalog.btrim(p_reason),'');
BEGIN
  IF v_actor IS NULL OR NOT private.is_primary_admin() THEN
    RAISE EXCEPTION 'Primary Admin authorization required' USING ERRCODE='42501';
  END IF;
  IF p_settlement_id IS NULL OR v_reason IS NULL
     OR pg_catalog.length(v_reason) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'A cancellation reason of 5–500 characters is required' USING ERRCODE='22023';
  END IF;

  SELECT s.* INTO v_settlement
  FROM public.subscription_vendor_change_settlements s
  WHERE s.id=p_settlement_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Vendor-change settlement not found' USING ERRCODE='P0002'; END IF;

  IF v_settlement.status='cancelled' THEN
    RETURN QUERY SELECT v_settlement.id,v_settlement.status,true;
    RETURN;
  END IF;
  IF v_settlement.status NOT IN ('pending_collection','pending_admin_approval') THEN
    RAISE EXCEPTION 'Only unsettled vendor-change requests can be cancelled' USING ERRCODE='23514';
  END IF;

  IF v_settlement.status='pending_collection' THEN
    SELECT c.* INTO v_collection
    FROM public.subscription_vendor_change_collections c
    WHERE c.settlement_id=v_settlement.id
    FOR UPDATE;
    IF NOT FOUND OR v_collection.status<>'pending' THEN
      RAISE EXCEPTION 'A surcharge already collected or disputed cannot be cancelled as pending' USING ERRCODE='23514';
    END IF;
    UPDATE public.subscription_vendor_change_collections
    SET status='rejected',reviewed_by_admin_id=v_actor,reviewed_at=pg_catalog.now(),
        review_reason=v_reason,updated_at=pg_catalog.now()
    WHERE id=v_collection.id;
  END IF;

  UPDATE public.subscription_vendor_change_settlements
  SET status='cancelled',updated_at=pg_catalog.now()
  WHERE id=v_settlement.id;

  INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
  VALUES(v_actor,'subscription.vendor_change.settlement_cancelled',
    'subscription_vendor_change_settlements',v_settlement.id::text,
    pg_catalog.jsonb_build_object('status',v_settlement.status),
    pg_catalog.jsonb_build_object('status','cancelled','reason',v_reason));

  RETURN QUERY SELECT v_settlement.id,'cancelled'::text,false;
END;
$function$;
REVOKE ALL ON FUNCTION private.cancel_subscription_vendor_change_settlement(uuid,text)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.cancel_subscription_vendor_change_settlement(
  p_settlement_id uuid,
  p_reason text
)
RETURNS TABLE(settlement_id uuid,status text,was_replayed boolean)
LANGUAGE sql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $function$
  SELECT * FROM private.cancel_subscription_vendor_change_settlement(p_settlement_id,p_reason);
$function$;
REVOKE ALL ON FUNCTION public.cancel_subscription_vendor_change_settlement(uuid,text)
  FROM PUBLIC,anon,service_role;
GRANT EXECUTE ON FUNCTION public.cancel_subscription_vendor_change_settlement(uuid,text)
  TO authenticated;

COMMIT;
