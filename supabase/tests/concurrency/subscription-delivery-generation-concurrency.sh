#!/usr/bin/env bash
set -euo pipefail

DB_URL="${DATABASE_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
CUSTOMER="a6610000-0000-4000-8000-000000000001"
ADDRESS="a6610000-0000-4000-8000-000000000010"
SUBSCRIPTION="a6610000-0000-4000-8000-000000000020"
READY_FILE="/tmp/dairybuy-p5-subscription-generation-ready"
LOCK_LOG="/tmp/dairybuy-p5-subscription-generation-lock.log"
WORKER_A_LOG="/tmp/dairybuy-p5-subscription-generation-a.log"
WORKER_B_LOG="/tmp/dairybuy-p5-subscription-generation-b.log"
DELIVERY_DATE="$(psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 -c \
  "SELECT (now() AT TIME ZONE 'Asia/Kolkata')::date + 1")"

cleanup() {
  psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL >/dev/null
BEGIN;
SET LOCAL session_replication_role='replica';
UPDATE public.inventory i
SET reserved_stock=GREATEST(0,i.reserved_stock-COALESCE((
  SELECT SUM(im.change_amount)::integer
  FROM public.inventory_movements im
  JOIN public.orders o ON o.id::text=im.reference_id
  WHERE o.subscription_id='$SUBSCRIPTION' AND im.inventory_id=i.id
    AND im.movement_type='order_reservation'
),0))
WHERE EXISTS (
  SELECT 1 FROM public.inventory_movements im
  JOIN public.orders o ON o.id::text=im.reference_id
  WHERE o.subscription_id='$SUBSCRIPTION' AND im.inventory_id=i.id
    AND im.movement_type='order_reservation'
);
DELETE FROM public.inventory_movements im USING public.orders o
WHERE o.id::text=im.reference_id AND o.subscription_id='$SUBSCRIPTION';
DELETE FROM public.payments p USING public.orders o
WHERE p.order_id=o.id AND o.subscription_id='$SUBSCRIPTION';
DELETE FROM public.order_items oi USING public.orders o
WHERE oi.order_id=o.id AND o.subscription_id='$SUBSCRIPTION';
DELETE FROM public.subscription_deliveries WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.orders WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.subscription_lifecycle_events WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.subscription_skip_records WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.subscription_item_vendor_changes WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.subscription_items WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.payments WHERE subscription_id='$SUBSCRIPTION';
DELETE FROM public.subscriptions WHERE id='$SUBSCRIPTION';
DELETE FROM public.customer_addresses WHERE id='$ADDRESS';
DELETE FROM public.customer_activity_events WHERE user_id='$CUSTOMER';
DELETE FROM public.staff_permissions WHERE user_id='$CUSTOMER';
DELETE FROM public.user_roles WHERE user_id='$CUSTOMER';
DELETE FROM public.profiles WHERE id='$CUSTOMER';
DELETE FROM auth.users WHERE id='$CUSTOMER';
COMMIT;
SQL
  rm -f "$READY_FILE" "$LOCK_LOG" "$WORKER_A_LOG" "$WORKER_B_LOG"
}
trap cleanup EXIT

cleanup

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('$CUSTOMER','authenticated','authenticated','p5-generation-race@test.invalid','',now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{"full_name":"P5 Generation Race"}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('$ADDRESS','$CUSTOMER','00000000-0000-0000-0000-000000000001','home',
   'P5 Generation Race','9000000661','P5 Generation Race Road','Kolkata','West Bengal','700046',true);

INSERT INTO public.subscriptions
  (id,subscription_number,customer_id,customer_address_id,service_area_id,delivery_slot_id,
   plan_type,status,start_date,end_date,next_delivery_date,auto_renew,subtotal_paise,
   discount_paise,total_paise,delivery_fee_paise,duration_days,idempotency_key,
   cod_activated_at,address_snapshot)
VALUES
  ('$SUBSCRIPTION','P5-GENERATION-RACE','$CUSTOMER','$ADDRESS',
   '00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000011',
   '7_day','active','$DELIVERY_DATE'::date,'$DELIVERY_DATE'::date+6,'$DELIVERY_DATE'::date,
   false,28700,0,28700,0,7,'a6610000-0000-4000-8000-000000000030',now(),
   (SELECT to_jsonb(a) FROM public.customer_addresses a WHERE a.id='$ADDRESS'));

INSERT INTO public.subscription_items
  (subscription_id,product_variant_id,vendor_id,milk_type,quantity,quantity_litres,
   price_per_delivery_paise,delivery_fee_per_delivery_paise,
   product_name_snapshot,variant_name_snapshot,vendor_name_snapshot,line_total_paise)
VALUES
  ('$SUBSCRIPTION','milk-cow-500ml','healthy-haryana','cow',1,0.5,4100,0,
   'Cow Milk','Cow Milk 500 ml','Healthy Haryana',4100);

INSERT INTO public.payments
  (subscription_id,amount_paise,currency,gateway,status,method)
VALUES
  ('$SUBSCRIPTION',28700,'INR','cod','pending','cod');
SQL

lock_and_generate() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL >"$LOCK_LOG" 2>&1
BEGIN;
SELECT id FROM public.subscriptions WHERE id='$SUBSCRIPTION' FOR UPDATE;
\! touch "$READY_FILE"
SELECT pg_sleep(1);
SET LOCAL request.jwt.claim.role='service_role';
SET LOCAL request.jwt.claims='{"role":"service_role"}';
SELECT generated_count||'/'||skipped_count||'/'||replayed_count
FROM public.generate_subscription_deliveries('$DELIVERY_DATE'::date);
COMMIT;
SQL
}

generate_while_locked() {
  psql "$DB_URL" -X -q -t -A -v ON_ERROR_STOP=1 <<SQL
BEGIN;
SET LOCAL request.jwt.claim.role='service_role';
SET LOCAL request.jwt.claims='{"role":"service_role"}';
SELECT generated_count||'/'||skipped_count||'/'||replayed_count
FROM public.generate_subscription_deliveries('$DELIVERY_DATE'::date);
COMMIT;
SQL
}

lock_and_generate &
worker_a=$!
for _ in {1..100}; do
  [[ -f "$READY_FILE" ]] && break
  sleep 0.05
done
if [[ ! -f "$READY_FILE" ]]; then
  echo "Generator lock worker did not acquire its subscription row lock"
  cat "$LOCK_LOG"
  exit 1
fi

generate_while_locked >"$WORKER_B_LOG" 2>&1 &
worker_b=$!

set +e
wait "$worker_b"; result_b=$?
wait "$worker_a"; result_a=$?
set -e
if [[ "$result_a" -ne 0 || "$result_b" -ne 0 ]]; then
  echo "Concurrent delivery generation call failed"
  cat "$LOCK_LOG" "$WORKER_A_LOG" "$WORKER_B_LOG" 2>/dev/null || true
  exit 1
fi

if ! grep -q '^1/0/0$' "$LOCK_LOG" || ! grep -q '^0/0/0$' "$WORKER_B_LOG"; then
  echo "Expected the lock owner to generate one row and SKIP LOCKED worker to generate zero"
  cat "$LOCK_LOG" "$WORKER_B_LOG"
  exit 1
fi

psql "$DB_URL" -v ON_ERROR_STOP=1 <<SQL
DO \$assertions\$
DECLARE
  v_deliveries integer;
  v_orders integer;
  v_linked integer;
  v_next_date date;
BEGIN
  SELECT count(*) INTO v_deliveries FROM public.subscription_deliveries
  WHERE subscription_id='$SUBSCRIPTION' AND delivery_date='$DELIVERY_DATE'::date;
  SELECT count(*) INTO v_orders FROM public.orders WHERE subscription_id='$SUBSCRIPTION';
  SELECT count(*) INTO v_linked FROM public.subscription_deliveries d
  JOIN public.orders o ON o.id=d.order_id AND o.subscription_id=d.subscription_id
  WHERE d.subscription_id='$SUBSCRIPTION' AND d.delivery_date='$DELIVERY_DATE'::date
    AND o.subscription_delivery_id=d.id;
  SELECT next_delivery_date INTO v_next_date FROM public.subscriptions WHERE id='$SUBSCRIPTION';
  IF v_deliveries<>1 OR v_orders<>1 OR v_linked<>1
     OR v_next_date<>'$DELIVERY_DATE'::date+1 THEN
    RAISE EXCEPTION 'Generation race invariant failed: deliveries %, orders %, linked %, next date %',
      v_deliveries,v_orders,v_linked,v_next_date;
  END IF;
END
\$assertions\$;
SQL

echo "PASS: concurrent generator calls created one delivery and one linked COD order"
echo "PASS: the locked worker used SKIP LOCKED and the winning worker advanced the cursor once"
