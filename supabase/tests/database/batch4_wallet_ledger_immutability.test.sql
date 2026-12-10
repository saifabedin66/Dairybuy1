-- Batch 4 (W1): wallet ledger rows are append-only at the database boundary.
BEGIN;
SELECT extensions.plan(5);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('b4000000-0000-4000-8000-000000000001','authenticated','authenticated',
   'batch4-wallet@test.invalid','',now(),'{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_wallet_accounts (id,customer_id,balance_paise)
VALUES ('b4000000-0000-4000-8000-000000000002','b4000000-0000-4000-8000-000000000001',1000);

INSERT INTO public.customer_wallet_transactions
  (wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description)
VALUES
  ('b4000000-0000-4000-8000-000000000002','b4000000-0000-4000-8000-000000000001','credit',1000,
   'subscription_refund','b4000000-0000-4000-8000-000000000003',
   'b4000000-0000-4000-8000-000000000010','Batch 4 wallet immutability fixture');

SELECT extensions.ok(
  EXISTS (
    SELECT 1 FROM pg_trigger
    WHERE tgrelid='public.customer_wallet_transactions'::regclass
      AND tgname='trg_prevent_customer_wallet_transaction_mutation'
      AND NOT tgisinternal
  ),
  'wallet ledger mutation guard trigger exists'
);

SELECT extensions.throws_ok(
  $$UPDATE public.customer_wallet_transactions SET amount_paise=9999
    WHERE customer_id='b4000000-0000-4000-8000-000000000001'$$,
  '42501',NULL,
  'wallet ledger rows cannot be updated'
);

SELECT extensions.throws_ok(
  $$DELETE FROM public.customer_wallet_transactions
    WHERE customer_id='b4000000-0000-4000-8000-000000000001'$$,
  '42501',NULL,
  'wallet ledger rows cannot be deleted'
);

SELECT extensions.lives_ok(
  $$INSERT INTO public.customer_wallet_transactions
      (wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description)
    VALUES
      ('b4000000-0000-4000-8000-000000000002','b4000000-0000-4000-8000-000000000001','debit',250,
       'order_payment','b4000000-0000-4000-8000-000000000004',
       'b4000000-0000-4000-8000-000000000011','Batch 4 append still works')$$,
  'wallet ledger remains appendable'
);

SELECT extensions.is(
  (SELECT amount_paise FROM public.customer_wallet_transactions
   WHERE idempotency_key='b4000000-0000-4000-8000-000000000010'),
  1000::bigint,
  'original wallet ledger amount is unchanged after rejected mutation'
);

SELECT * FROM extensions.finish();
ROLLBACK;
