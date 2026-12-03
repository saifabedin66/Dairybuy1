#!/usr/bin/env bash
set -euo pipefail

DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
ADMIN="f3440000-0000-4000-8000-000000000001"
CUSTOMER="f3440000-0000-4000-8000-000000000002"
ADDRESS="f3440000-0000-4000-8000-000000000010"
ORDER="f3440000-0000-4000-8000-000000000101"
AREA="00000000-0000-0000-0000-000000000001"
SLOT="00000000-0000-0000-0000-000000000011"
VARIANT="milk-cow-500ml"

cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL >/dev/null 2>&1 || true
DELETE FROM public.delivery_assignment_orders WHERE order_id='$ORDER'::uuid;
DELETE FROM public.delivery_assignments WHERE staff_id='$ADMIN'::uuid
 AND delivery_date=(now() AT TIME ZONE 'Asia/Kolkata')::date+1
 AND delivery_slot_id='$SLOT'::uuid AND service_area_id='$AREA'::uuid;
DELETE FROM public.audit_logs WHERE user_id='$ADMIN'::uuid\n AND (action='cod_order.delivery_assigned' OR record_id='$ORDER');
DELETE FROM public.order_status_history WHERE order_id='$ORDER'::uuid;
DELETE FROM public.inventory_movements WHERE reference_id='$ORDER';
DELETE FROM public.payments WHERE order_id='$ORDER'::uuid;
DELETE FROM public.orders WHERE id='$ORDER'::uuid;
DELETE FROM public.customer_addresses WHERE id='$ADDRESS'::uuid;
DELETE FROM auth.users WHERE id IN ('$ADMIN'::uuid,'$CUSTOMER'::uuid);
UPDATE public.inventory SET reserved_stock=0,available_stock=0,safety_stock=0
 WHERE product_variant_id='$VARIANT' AND service_area_id='$AREA'::uuid;
SQL
}
trap cleanup EXIT

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
INSERT INTO auth.users
 (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('$ADMIN'::uuid,'authenticated','authenticated','Dairybuy@gmail.com','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
 ('$CUSTOMER'::uuid,'authenticated','authenticated','p34-race@test.invalid','',now(),
  '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P3.4 Race"}'::jsonb);
UPDATE public.user_roles SET role='admin' WHERE user_id='$ADMIN'::uuid;
INSERT INTO public.customer_addresses
 (id,customer_id,service_area_id,recipient_name,phone,address_line1,pincode,is_default)
VALUES ('$ADDRESS'::uuid,'$CUSTOMER'::uuid,'$AREA'::uuid,'P3.4 Race','9000000034','P3.4 Race Address','700046',true);
UPDATE public.inventory SET available_stock=0,reserved_stock=1,safety_stock=0
 WHERE product_variant_id='$VARIANT' AND service_area_id='$AREA'::uuid;
INSERT INTO public.orders
 (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,order_type,status,
  subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method,delivery_date)
VALUES ('$ORDER'::uuid,'$CUSTOMER'::uuid,'$ADDRESS'::uuid,'$AREA'::uuid,'$SLOT'::uuid,
  'one_time','processing',10000,0,10000,'pending','cod',(now() AT TIME ZONE 'Asia/Kolkata')::date+1);
INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT id,1,'order_reservation','$ORDER','P3.4 cancellation-vs-dispatch race','$CUSTOMER'::uuid
FROM public.inventory WHERE product_variant_id='$VARIANT' AND service_area_id='$AREA'::uuid;
INSERT INTO public.payments(order_id,method,status,amount_paise)
VALUES ('$ORDER'::uuid,'cod','pending',10000);
SQL

cancel_order() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$CUSTOMER',true);
SELECT set_config('request.jwt.claims','{"sub":"$CUSTOMER","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT pg_sleep(0.15);
SELECT order_id::text FROM public.cancel_customer_cod_order('$ORDER'::uuid);
COMMIT;
SQL
}

dispatch_order() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SELECT set_config('request.jwt.claim.sub','$ADMIN',true);
SELECT set_config('request.jwt.claims','{"sub":"$ADMIN","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT pg_sleep(0.15);
SELECT order_id::text FROM public.dispatch_one_time_cod_order_as_primary_admin('$ORDER'::uuid,'P3.4 race test');
COMMIT;
SQL
}

set +e
cancel_order >/tmp/p34-cancel-race.log 2>&1 & cancel_pid=$!
dispatch_order >/tmp/p34-dispatch-race.log 2>&1 & dispatch_pid=$!
wait "$cancel_pid"; cancel_status=$?
wait "$dispatch_pid"; dispatch_status=$?
set -e

if [[ "$cancel_status" -eq "$dispatch_status" ]]; then
  echo "Expected exactly one cancellation/dispatch transaction to win"
  cat /tmp/p34-cancel-race.log /tmp/p34-dispatch-race.log
  exit 1
fi

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
DO \$assertions\$
DECLARE
  v_status text;
  v_links integer;
  v_cancel_history integer;
  v_dispatch_history integer;
  v_reserved integer;
  v_release integer;
  v_payment text;
BEGIN
  SELECT status::text INTO v_status FROM public.orders WHERE id='$ORDER'::uuid;
  SELECT count(*) INTO v_links FROM public.delivery_assignment_orders WHERE order_id='$ORDER'::uuid;
  SELECT count(*) INTO v_cancel_history FROM public.order_status_history
    WHERE order_id='$ORDER'::uuid AND to_status='cancelled';
  SELECT count(*) INTO v_dispatch_history FROM public.order_status_history
    WHERE order_id='$ORDER'::uuid AND to_status='out_for_delivery';
  SELECT i.reserved_stock INTO v_reserved FROM public.inventory i
    WHERE i.product_variant_id='$VARIANT' AND i.service_area_id='$AREA'::uuid;
  SELECT count(*) INTO v_release FROM public.inventory_movements
    WHERE reference_id='$ORDER' AND movement_type='order_reservation_release';
  SELECT status::text INTO v_payment FROM public.payments WHERE order_id='$ORDER'::uuid;

  IF v_status='cancelled' THEN
    IF v_links<>0 OR v_cancel_history<>1 OR v_dispatch_history<>0
       OR v_reserved<>0 OR v_release<>1 OR v_payment<>'pending' THEN
      RAISE EXCEPTION 'Cancellation won but stale dispatch/release state remains';
    END IF;
  ELSIF v_status='out_for_delivery' THEN
    IF v_links<>1 OR v_cancel_history<>0 OR v_dispatch_history<>1
       OR v_reserved<>1 OR v_release<>0 OR v_payment<>'pending' THEN
      RAISE EXCEPTION 'Dispatch won but cancellation or inventory state is inconsistent';
    END IF;
  ELSE
    RAISE EXCEPTION 'Unexpected terminal race state: %',v_status;
  END IF;
END
\$assertions\$;
SQL

echo "PASS: exactly one order-row-locked cancellation/dispatch transaction won"
echo "PASS: losing path left no stale assignment, duplicate history or inventory release"
echo "PASS: COD payment remained pending in either valid outcome"
