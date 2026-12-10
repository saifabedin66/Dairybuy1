#!/usr/bin/env bash
# S6/W3: parallel refund request and approval races.
# - Two customers race the same eligibility: exactly one pending request must win.
# - Two Primary Admin approvals race the same request: one applies, one replays,
#   and the wallet/refund ledger must be credited exactly once.
set -euo pipefail

DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
CUSTOMER="a6620000-0000-4000-8000-000000000001"
ADMIN="a6620000-0000-4000-8000-000000000002"
ADDRESS="a6620000-0000-4000-8000-000000000010"
SUBSCRIPTION="a6620000-0000-4000-8000-000000000020"
PAYMENT="a6620000-0000-4000-8000-000000000031"
COLLECTION="a6620000-0000-4000-8000-000000000040"
REQUEST_A_KEY="a6620000-0000-4000-8000-000000000050"
REQUEST_B_KEY="a6620000-0000-4000-8000-000000000051"
REQUEST_READY="/tmp/dairybuy-refund-request-ready"
REQUEST_A_LOG="/tmp/dairybuy-refund-request-a.log"
REQUEST_B_LOG="/tmp/dairybuy-refund-request-b.log"
APPROVAL_READY="/tmp/dairybuy-refund-approval-ready"
APPROVAL_A_LOG="/tmp/dairybuy-refund-approval-a.log"
APPROVAL_B_LOG="/tmp/dairybuy-refund-approval-b.log"

cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL >/dev/null
BEGIN;
SET LOCAL session_replication_role='replica';
DELETE FROM public.subscription_refund_request_days WHERE refund_request_id IN (
  SELECT id FROM public.subscription_refund_requests WHERE customer_id='$CUSTOMER'
);
DELETE FROM public.subscription_refund_requests WHERE customer_id='$CUSTOMER';
DELETE FROM public.customer_wallet_transactions WHERE customer_id='$CUSTOMER';
DELETE FROM public.customer_wallet_accounts WHERE customer_id='$CUSTOMER';
DELETE FROM public.subscription_package_cash_collections WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.subscription_day_allocations WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.payments WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.audit_logs WHERE user_id='$CUSTOMER';
DELETE FROM public.subscriptions WHERE id='$SUBSCRIPTION';
DELETE FROM public.customer_addresses WHERE id='$ADDRESS';
DELETE FROM public.user_roles WHERE user_id IN ('$CUSTOMER','$ADMIN');
DELETE FROM public.profiles WHERE id IN ('$CUSTOMER','$ADMIN');
DELETE FROM auth.users WHERE id IN ('$CUSTOMER','$ADMIN');
COMMIT;
SQL
  rm -f "$REQUEST_READY" "$REQUEST_A_LOG" "$REQUEST_B_LOG" \
        "$APPROVAL_READY" "$APPROVAL_A_LOG" "$APPROVAL_B_LOG"
}
trap cleanup EXIT

cleanup

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('$CUSTOMER','authenticated','authenticated','p6-4-refund-race@test.invalid','',now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P6.4 Refund Race"}'::jsonb),
  ('$ADMIN','authenticated','authenticated','dairybuy@gmail.com','',now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"Dairybuy Primary Admin"}'::jsonb);

UPDATE public.user_roles SET role='admin'::public.user_role_enum WHERE user_id='$ADMIN';

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('$ADDRESS','$CUSTOMER','00000000-0000-0000-0000-000000000001','home',
   'P6.4 Refund Race','9000000662','P6.4 Refund Race Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   payment_verified_at,cod_activated_at,address_snapshot)
VALUES
  ('$SUBSCRIPTION','P6-4-REFUND-RACE','$CUSTOMER','$ADDRESS',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active',(now() AT TIME ZONE 'Asia/Kolkata')::date,
   (now() AT TIME ZONE 'Asia/Kolkata')::date+6,(now() AT TIME ZONE 'Asia/Kolkata')::date,
   false,7000,0,7000,0,7,'a6620000-0000-4000-8000-000000000030',NULL,now(),
   (SELECT to_jsonb(a) FROM public.customer_addresses a WHERE a.id='$ADDRESS'));

INSERT INTO public.payments
  (id,subscription_id,amount_paise,currency,gateway,status,method)
VALUES
  ('$PAYMENT','$SUBSCRIPTION',7000,'INR','cod','pending','cod');

-- The COD activation audit event freezes the seven daily package allocations.
INSERT INTO public.audit_logs(user_id,action,table_name,record_id,old_values,new_values)
VALUES
  ('$CUSTOMER','subscription.cod.activated','subscriptions','$SUBSCRIPTION',
   '{}'::jsonb,'{"payment_mode":"cod"}'::jsonb);

UPDATE public.subscription_day_allocations
SET status='cancelled'
WHERE subscription_id='$SUBSCRIPTION'
  AND delivery_date=(SELECT min(delivery_date) FROM public.subscription_day_allocations
                     WHERE subscription_id='$SUBSCRIPTION');

UPDATE public.payments SET status='captured',updated_at=now() WHERE id='$PAYMENT';

INSERT INTO public.subscription_package_cash_collections
  (id,subscription_id,payment_id,amount_collected_paise,recorded_by_admin_id,idempotency_key,receipt_reference)
VALUES
  ('$COLLECTION','$SUBSCRIPTION','$PAYMENT',7000,'$ADMIN',
   'a6620000-0000-4000-8000-000000000060','P6.4 refund race receipt');
SQL

# Guard the fixture: exactly seven allocations of 1000 each and one refundable day.
psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL | grep -qx '7/1000/7000'
SELECT count(*)||'/'||(SELECT allocated_amount_paise FROM public.subscription_day_allocations
  WHERE subscription_id='$SUBSCRIPTION' AND status='cancelled')||'/'||
  (SELECT sum(allocated_amount_paise) FROM public.subscription_day_allocations
   WHERE subscription_id='$SUBSCRIPTION')
FROM public.subscription_day_allocations WHERE subscription_id='$SUBSCRIPTION';
SQL

request_with_lock() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL >"$REQUEST_A_LOG" 2>&1
BEGIN;
SET LOCAL request.jwt.claim.sub='$CUSTOMER';
SET LOCAL request.jwt.claims='{"sub":"$CUSTOMER","role":"authenticated"}';
SELECT id AS locked_subscription FROM public.subscriptions WHERE id='$SUBSCRIPTION' FOR UPDATE \gset
\! touch "$REQUEST_READY"
SELECT pg_sleep(1);
SELECT refund_request_id||'|'||status||'|'||eligible_amount_paise||'|'||requested_amount_paise||'|'||was_replayed
FROM public.request_subscription_refund('$SUBSCRIPTION',1000,'Refund race request A','$REQUEST_A_KEY');
COMMIT;
SQL
}

request_contender() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL >"$REQUEST_B_LOG" 2>&1
BEGIN;
SET LOCAL request.jwt.claim.sub='$CUSTOMER';
SET LOCAL request.jwt.claims='{"sub":"$CUSTOMER","role":"authenticated"}';
SELECT refund_request_id||'|'||status||'|'||eligible_amount_paise||'|'||requested_amount_paise||'|'||was_replayed
FROM public.request_subscription_refund('$SUBSCRIPTION',1000,'Refund race request B','$REQUEST_B_KEY');
COMMIT;
SQL
}

request_with_lock &
worker_a=$!
for _ in {1..100}; do
  [[ -f "$REQUEST_READY" ]] && break
  sleep 0.05
done
if [[ ! -f "$REQUEST_READY" ]]; then
  echo "Refund request lock worker did not acquire its subscription row lock"
  cat "$REQUEST_A_LOG"
  exit 1
fi

request_contender &
worker_b=$!

set +e
wait "$worker_a"; result_a=$?
wait "$worker_b"; result_b=$?
set -e
if [[ "$result_a" -ne 0 ]]; then
  echo "Winning refund request unexpectedly failed"
  cat "$REQUEST_A_LOG"
  exit 1
fi
if [[ "$result_b" -eq 0 ]]; then
  echo "Contending refund request unexpectedly succeeded despite the reserved allocation"
  cat "$REQUEST_B_LOG"
  exit 1
fi
if ! grep -q 'Requested refund exceeds eligible unused package allocation' "$REQUEST_B_LOG"; then
  echo "Contending refund request failed for the wrong reason"
  cat "$REQUEST_B_LOG"
  exit 1
fi
if ! grep -Eq '^[0-9a-f-]{36}\|pending\|1000\|1000\|false$' "$REQUEST_A_LOG"; then
  echo "Winning refund request did not return a fresh pending 1000-paise reservation"
  cat "$REQUEST_A_LOG"
  exit 1
fi
REQUEST_ID="$(grep -Eo '^[0-9a-f-]{36}' "$REQUEST_A_LOG")"

approve_with_lock() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL >"$APPROVAL_A_LOG" 2>&1
BEGIN;
SET LOCAL request.jwt.claim.sub='$ADMIN';
SET LOCAL request.jwt.claims='{"sub":"$ADMIN","role":"authenticated","email":"dairybuy@gmail.com"}';
SELECT id AS locked_request FROM public.subscription_refund_requests WHERE id='$REQUEST_ID' FOR UPDATE \gset
\! touch "$APPROVAL_READY"
SELECT pg_sleep(1);
SELECT refund_request_id||'|'||status||'|'||was_replayed
FROM public.review_subscription_refund('$REQUEST_ID','approve','Refund race approval A');
COMMIT;
SQL
}

approve_contender() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL >"$APPROVAL_B_LOG" 2>&1
BEGIN;
SET LOCAL request.jwt.claim.sub='$ADMIN';
SET LOCAL request.jwt.claims='{"sub":"$ADMIN","role":"authenticated","email":"dairybuy@gmail.com"}';
SELECT refund_request_id||'|'||status||'|'||was_replayed
FROM public.review_subscription_refund('$REQUEST_ID','approve','Refund race approval B');
COMMIT;
SQL
}

approve_with_lock &
worker_c=$!
for _ in {1..100}; do
  [[ -f "$APPROVAL_READY" ]] && break
  sleep 0.05
done
if [[ ! -f "$APPROVAL_READY" ]]; then
  echo "Refund approval lock worker did not acquire its refund request row lock"
  cat "$APPROVAL_A_LOG"
  exit 1
fi

approve_contender &
worker_d=$!

set +e
wait "$worker_c"; result_c=$?
wait "$worker_d"; result_d=$?
set -e
if [[ "$result_c" -ne 0 || "$result_d" -ne 0 ]]; then
  echo "Concurrent refund approval call failed"
  cat "$APPROVAL_A_LOG" "$APPROVAL_B_LOG" 2>/dev/null || true
  exit 1
fi
if ! grep -qx "$REQUEST_ID|approved|false" "$APPROVAL_A_LOG" \
   || ! grep -qx "$REQUEST_ID|approved|true" "$APPROVAL_B_LOG"; then
  echo "Expected the lock owner to approve once and the contender to replay"
  cat "$APPROVAL_A_LOG" "$APPROVAL_B_LOG"
  exit 1
fi

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
DO \$assertions\$
DECLARE
  v_transactions integer;
  v_balance bigint;
  v_status text;
  v_wallet_tx uuid;
  v_reviewer uuid;
  v_refunded integer;
  v_allocation_status text;
BEGIN
  SELECT count(*) INTO v_transactions
  FROM public.customer_wallet_transactions
  WHERE customer_id='$CUSTOMER' AND source_type='subscription_refund' AND source_id='$REQUEST_ID';

  SELECT balance_paise INTO v_balance
  FROM public.customer_wallet_accounts WHERE customer_id='$CUSTOMER';

  SELECT status,wallet_transaction_id,reviewed_by_admin_id
    INTO v_status,v_wallet_tx,v_reviewer
  FROM public.subscription_refund_requests WHERE id='$REQUEST_ID';

  SELECT refunded_amount_paise,status INTO v_refunded,v_allocation_status
  FROM public.subscription_day_allocations
  WHERE subscription_id='$SUBSCRIPTION'
    AND delivery_date=(SELECT min(delivery_date) FROM public.subscription_day_allocations
                       WHERE subscription_id='$SUBSCRIPTION');

  IF v_transactions<>1 OR v_balance<>1000 OR v_status<>'approved'
     OR v_wallet_tx IS NULL OR v_reviewer<>'$ADMIN'::uuid
     OR v_refunded<>1000 OR v_allocation_status<>'refunded' THEN
    RAISE EXCEPTION
      'Refund approval race invariant failed: tx %, balance %, status %, wallet_tx %, reviewer %, refunded %, allocation %',
      v_transactions,v_balance,v_status,v_wallet_tx,v_reviewer,v_refunded,v_allocation_status;
  END IF;
END
\$assertions\$;
SQL

echo "PASS: concurrent refund requests reserved eligibility exactly once"
echo "PASS: concurrent Primary Admin approvals credited the wallet and refunded the day exactly once"
