#!/usr/bin/env bash
set -euo pipefail

DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
ADMIN="f3220000-0000-4000-8000-000000000001"
CUSTOMER="f3220000-0000-4000-8000-000000000002"
ADDRESS="f3220000-0000-4000-8000-000000000010"
ORDER_A="f3220000-0000-4000-8000-000000000101"
ORDER_B="f3220000-0000-4000-8000-000000000102"
AREA="00000000-0000-0000-0000-000000000001"
SLOT="00000000-0000-0000-0000-000000000011"

cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL >/dev/null 2>&1 || true
DELETE FROM public.delivery_assignment_orders WHERE order_id IN ('$ORDER_A'::uuid,'$ORDER_B'::uuid);
DELETE FROM public.delivery_assignments
 WHERE staff_id='$ADMIN'::uuid
   AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date + 1
   AND delivery_slot_id='$SLOT'::uuid AND service_area_id='$AREA'::uuid;
DELETE FROM public.audit_logs
 WHERE user_id='$ADMIN'::uuid
   AND (action='cod_order.delivery_assigned'
        OR record_id IN ('$ORDER_A','$ORDER_B'));
DELETE FROM public.orders WHERE id IN ('$ORDER_A'::uuid,'$ORDER_B'::uuid);
DELETE FROM public.customer_addresses WHERE id='$ADDRESS'::uuid;
DELETE FROM auth.users WHERE id IN ('$ADMIN'::uuid,'$CUSTOMER'::uuid);
SQL
}
trap cleanup EXIT

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('$ADMIN'::uuid,'authenticated','authenticated','Dairybuy@gmail.com','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
 ('$CUSTOMER'::uuid,'authenticated','authenticated','p32-dispatch-race@test.invalid','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);
UPDATE public.user_roles SET role='admin' WHERE user_id='$ADMIN'::uuid;
INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,recipient_name,phone,address_line1,pincode,is_default)
VALUES
 ('$ADDRESS'::uuid,'$CUSTOMER'::uuid,'$AREA'::uuid,'Dispatch Race','9000000032',
  'Dispatch race address','700046',true);
INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,order_type,status,
  subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,delivery_date)
VALUES
 ('$ORDER_A'::uuid,'$CUSTOMER'::uuid,'$ADDRESS'::uuid,'$AREA'::uuid,'$SLOT'::uuid,
  'one_time','processing',10000,0,10000,'pending','cod',(now() AT TIME ZONE 'Asia/Kolkata')::date+1),
 ('$ORDER_B'::uuid,'$CUSTOMER'::uuid,'$ADDRESS'::uuid,'$AREA'::uuid,'$SLOT'::uuid,
  'one_time','processing',12000,0,12000,'pending','cod',(now() AT TIME ZONE 'Asia/Kolkata')::date+1);
SQL

dispatch() {
  local order_id="$1"
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$ADMIN',true);
SELECT set_config('request.jwt.claims','{"sub":"$ADMIN","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT pg_sleep(0.15);
SELECT order_id::text || ':' || was_already_applied::text
FROM public.dispatch_one_time_cod_order_as_primary_admin('$order_id'::uuid,NULL);
COMMIT;
SQL
}

set +e
dispatch "$ORDER_A" > /tmp/p32-dispatch-a1.log 2>&1 & pid_a1=$!
dispatch "$ORDER_A" > /tmp/p32-dispatch-a2.log 2>&1 & pid_a2=$!
dispatch "$ORDER_B" > /tmp/p32-dispatch-b.log 2>&1 & pid_b=$!
wait "$pid_a1"; result_a1=$?
wait "$pid_a2"; result_a2=$?
wait "$pid_b"; result_b=$?
set -e

if [[ "$result_a1" -ne 0 || "$result_a2" -ne 0 || "$result_b" -ne 0 ]]; then
  echo "Concurrent dispatch RPC failed"
  cat /tmp/p32-dispatch-a1.log /tmp/p32-dispatch-a2.log /tmp/p32-dispatch-b.log
  exit 1
fi

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
DO \$assertions\$
DECLARE
  v_links integer;
  v_runs integer;
  v_a_links integer;
  v_b_links integer;
  v_a_status text;
  v_b_status text;
  v_a_history integer;
  v_b_history integer;
  v_audit integer;
BEGIN
  SELECT count(*) INTO v_links FROM public.delivery_assignment_orders
   WHERE order_id IN ('$ORDER_A'::uuid,'$ORDER_B'::uuid);
  SELECT count(*) INTO v_runs FROM public.delivery_assignments
   WHERE staff_id='$ADMIN'::uuid
     AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date+1
     AND delivery_slot_id='$SLOT'::uuid AND service_area_id='$AREA'::uuid
     AND status='in_progress';
  SELECT count(*) INTO v_a_links FROM public.delivery_assignment_orders WHERE order_id='$ORDER_A'::uuid;
  SELECT count(*) INTO v_b_links FROM public.delivery_assignment_orders WHERE order_id='$ORDER_B'::uuid;
  SELECT status::text INTO v_a_status FROM public.orders WHERE id='$ORDER_A'::uuid;
  SELECT status::text INTO v_b_status FROM public.orders WHERE id='$ORDER_B'::uuid;
  SELECT count(*) INTO v_a_history FROM public.order_status_history
   WHERE order_id='$ORDER_A'::uuid AND to_status='out_for_delivery';
  SELECT count(*) INTO v_b_history FROM public.order_status_history
   WHERE order_id='$ORDER_B'::uuid AND to_status='out_for_delivery';
  SELECT count(*) INTO v_audit FROM public.audit_logs
   WHERE action='cod_order.delivery_assigned'
     AND new_values->>'staff_id'='$ADMIN';
  IF v_links<>2 OR v_runs<>1 OR v_a_links<>1 OR v_b_links<>1
     OR v_a_status<>'out_for_delivery' OR v_b_status<>'out_for_delivery'
     OR v_a_history<>1 OR v_b_history<>1 OR v_audit<>2 THEN
    RAISE EXCEPTION 'Dispatch concurrency invariant failed: links %, runs %, A links %, B links %, statuses % / %, history % / %, audit %',
      v_links,v_runs,v_a_links,v_b_links,v_a_status,v_b_status,v_a_history,v_b_history,v_audit;
  END IF;
END
\$assertions\$;
SQL

echo "PASS: simultaneous retries for one order produced one assignment link"
echo "PASS: simultaneous different orders in one date/slot/area reused one active dispatch run"
echo "PASS: both orders transitioned once, with one history and audit event each"
