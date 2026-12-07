-- P6.4 behavior regression: wallet-assisted one-time COD debit, replay and cancellation restoration.
-- Uses isolated synthetic customers and rolls back every row at the end.
BEGIN;
SELECT extensions.plan(17);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('e6410000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p6-4-wallet-partial@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('e6410000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p6-4-wallet-full@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_addresses
  (id,customer_id,service_area_id,address_type,recipient_name,phone,address_line1,city,state,pincode,is_default)
VALUES
  ('e6410000-0000-4000-8000-000000000011','e6410000-0000-4000-8000-000000000001',
   '00000000-0000-0000-0000-000000000001','home','P6.4 Partial','9000000641',
   'P6.4 Partial Wallet Test','Kolkata','West Bengal','700046',true),
  ('e6410000-0000-4000-8000-000000000012','e6410000-0000-4000-8000-000000000002',
   '00000000-0000-0000-0000-000000000001','home','P6.4 Full','9000000642',
   'P6.4 Full Wallet Test','Kolkata','West Bengal','700046',true);

INSERT INTO public.customer_wallet_accounts(id,customer_id,balance_paise)
VALUES
  ('e6410000-0000-4000-8000-000000000021','e6410000-0000-4000-8000-000000000001',7000),
  ('e6410000-0000-4000-8000-000000000022','e6410000-0000-4000-8000-000000000002',5000);

INSERT INTO public.orders
  (id,customer_id,customer_address_id,service_area_id,delivery_slot_id,delivery_date,idempotency_key,
   order_type,status,subtotal_paise,delivery_fee_paise,total_paise,payment_status,payment_method)
VALUES
  ('e6410000-0000-4000-8000-000000000031','e6410000-0000-4000-8000-000000000001',
   'e6410000-0000-4000-8000-000000000011','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date+1,
   'e6410000-aaaa-4aaa-8aaa-000000000031','one_time','pending_confirmation',10000,0,10000,'pending','cod'),
  ('e6410000-0000-4000-8000-000000000032','e6410000-0000-4000-8000-000000000002',
   'e6410000-0000-4000-8000-000000000012','00000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-000000000011',(now() AT TIME ZONE 'Asia/Kolkata')::date+1,
   'e6410000-aaaa-4aaa-8aaa-000000000032','one_time','pending_confirmation',5000,0,5000,'pending','cod');

INSERT INTO public.payments(order_id,amount_paise,currency,gateway,status,method)
VALUES
  ('e6410000-0000-4000-8000-000000000031',10000,'INR','cod','pending','cod'),
  ('e6410000-0000-4000-8000-000000000032',5000,'INR','cod','pending','cod');

-- Both cancellation paths require the same reservation-ledger evidence as
-- ordinary COD orders. Seed two disposable reserved units for these fixtures.
WITH chosen AS (
  SELECT id FROM public.inventory
  WHERE service_area_id='00000000-0000-0000-0000-000000000001'
  ORDER BY id LIMIT 1
), reserved AS (
  UPDATE public.inventory i
  SET reserved_stock=i.reserved_stock+2,updated_at=now()
  FROM chosen c WHERE i.id=c.id
  RETURNING i.id
)
INSERT INTO public.inventory_movements(inventory_id,change_amount,movement_type,reference_id,notes,created_by)
SELECT r.id,1,'order_reservation',v.order_id::uuid,
       'P6.4 wallet cancellation fixture reservation',v.customer_id::uuid
FROM reserved r
CROSS JOIN (VALUES
  ('e6410000-0000-4000-8000-000000000031','e6410000-0000-4000-8000-000000000001'),
  ('e6410000-0000-4000-8000-000000000032','e6410000-0000-4000-8000-000000000002')
) AS v(order_id,customer_id);

-- Partial wallet use: the full available 7,000 paise leaves exactly 3,000 COD.
SELECT set_config('request.jwt.claim.sub','e6410000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e6410000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

RESET ROLE;
SELECT extensions.is(
  (SELECT wallet_applied_paise FROM private.apply_customer_wallet_to_cod_order(
    'e6410000-0000-4000-8000-000000000031')),
  7000,
  'partial wallet debit applies the full available wallet balance'
);
SELECT extensions.is(
  (SELECT remaining_cod_paise FROM private.apply_customer_wallet_to_cod_order(
    'e6410000-0000-4000-8000-000000000031')),
  3000,
  'remaining COD payable is the exact order remainder'
);
SELECT extensions.is(
  (SELECT balance_paise FROM public.customer_wallet_accounts
   WHERE customer_id='e6410000-0000-4000-8000-000000000001'),
  0::bigint,
  'wallet balance decreases by the exact applied amount'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions
   WHERE source_type='order_payment' AND source_id='e6410000-0000-4000-8000-000000000031'
     AND direction='debit' AND amount_paise=7000),
  1,
  'partial wallet application creates one exact debit ledger entry'
);
SELECT extensions.is(
  (SELECT amount_paise FROM public.payments
   WHERE order_id='e6410000-0000-4000-8000-000000000031'
     AND gateway='cod' AND method='cod' AND status='pending'),
  3000,
  'partial wallet application leaves a pending COD payment for the remainder'
);
SELECT extensions.is(
  (SELECT was_replayed FROM private.apply_customer_wallet_to_cod_order(
    'e6410000-0000-4000-8000-000000000031')),
  true,
  'repeating wallet application replays without a second debit'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions
   WHERE source_type='order_payment' AND source_id='e6410000-0000-4000-8000-000000000031'
     AND direction='debit'),
  1,
  'wallet debit replay does not duplicate the debit ledger'
);

SELECT set_config('request.jwt.claim.sub','e6410000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e6410000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;
SELECT extensions.is(
  (SELECT resulting_status::text FROM public.cancel_customer_cod_order(
    'e6410000-0000-4000-8000-000000000031')),
  'cancelled',
  'customer cancellation RPC accepts an eligible partially wallet-paid COD order'
);
RESET ROLE;
SELECT extensions.is(
  (SELECT balance_paise FROM public.customer_wallet_accounts
   WHERE customer_id='e6410000-0000-4000-8000-000000000001'),
  7000::bigint,
  'cancellation restores the exact partial wallet debit'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions
   WHERE source_type='order_payment' AND source_id='e6410000-0000-4000-8000-000000000031'
     AND direction='credit' AND amount_paise=7000),
  1,
  'cancellation appends one exact wallet restoration credit'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.payments
   WHERE order_id='e6410000-0000-4000-8000-000000000031'
     AND gateway='cod' AND method='cod' AND status='pending' AND amount_paise=3000),
  1,
  'partial-wallet cancellation leaves the unpaid COD payment pending and unchanged'
);
UPDATE public.orders SET status='cancelled',updated_at=now()
WHERE id='e6410000-0000-4000-8000-000000000031';
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions
   WHERE source_type='order_payment' AND source_id='e6410000-0000-4000-8000-000000000031'
     AND direction='credit'),
  1,
  'replayed cancellation cannot duplicate wallet restoration'
);
RESET ROLE;

-- Full wallet use: zero COD payable is captured as wallet and reversed on cancellation.
SELECT set_config('request.jwt.claim.sub','e6410000-0000-4000-8000-000000000002',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e6410000-0000-4000-8000-000000000002","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

RESET ROLE;
SELECT extensions.is(
  (SELECT remaining_cod_paise FROM private.apply_customer_wallet_to_cod_order(
    'e6410000-0000-4000-8000-000000000032')),
  0,
  'wallet covering the full order leaves zero COD payable'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.payments
   WHERE order_id='e6410000-0000-4000-8000-000000000032'
     AND gateway='wallet' AND method='wallet' AND status='captured' AND amount_paise=5000),
  1,
  'fully wallet-paid order records one captured wallet payment for the debit'
);
SELECT extensions.is(
  (SELECT resulting_status::text FROM public.cancel_customer_cod_order(
    'e6410000-0000-4000-8000-000000000032')),
  'cancelled',
  'customer can cancel a fully wallet-paid COD order before delivery'
);
SELECT extensions.is(
  (SELECT balance_paise FROM public.customer_wallet_accounts
   WHERE customer_id='e6410000-0000-4000-8000-000000000002'),
  5000::bigint,
  'full-wallet cancellation restores the complete wallet balance'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.payments
   WHERE order_id='e6410000-0000-4000-8000-000000000032'
     AND gateway='wallet' AND method='wallet' AND status='refunded' AND amount_paise=5000),
  1,
  'full-wallet cancellation reverses the captured wallet payment to refunded'
);

RESET ROLE;
SELECT * FROM extensions.finish();
ROLLBACK;
