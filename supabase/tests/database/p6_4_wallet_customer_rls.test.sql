-- P6.4 runtime RLS regression: wallet rows are visible only to their owner.
-- All synthetic rows are isolated and rolled back.
BEGIN;
SELECT extensions.plan(6);

INSERT INTO auth.users
  (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data)
VALUES
  ('e6420000-0000-4000-8000-000000000001','authenticated','authenticated',
   'p6-4-wallet-rls-one@test.invalid','',now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb),
  ('e6420000-0000-4000-8000-000000000002','authenticated','authenticated',
   'p6-4-wallet-rls-two@test.invalid','',now(),
   '{"provider":"email","providers":["email"]}'::jsonb,'{}'::jsonb);

INSERT INTO public.customer_wallet_accounts(id,customer_id,balance_paise)
VALUES
  ('e6420000-0000-4000-8000-000000000011','e6420000-0000-4000-8000-000000000001',1200),
  ('e6420000-0000-4000-8000-000000000012','e6420000-0000-4000-8000-000000000002',3400);

INSERT INTO public.customer_wallet_transactions
  (id,wallet_account_id,customer_id,direction,amount_paise,source_type,source_id,idempotency_key,description)
VALUES
  ('e6420000-0000-4000-8000-000000000021',
   'e6420000-0000-4000-8000-000000000011',
   'e6420000-0000-4000-8000-000000000001','credit',1200,
   'subscription_refund','e6420000-0000-4000-8000-000000000031',
   'e6420000-0000-4000-8000-000000000041','P6.4 wallet RLS fixture one'),
  ('e6420000-0000-4000-8000-000000000022',
   'e6420000-0000-4000-8000-000000000012',
   'e6420000-0000-4000-8000-000000000002','credit',3400,
   'subscription_refund','e6420000-0000-4000-8000-000000000032',
   'e6420000-0000-4000-8000-000000000042','P6.4 wallet RLS fixture two');

SELECT set_config('request.jwt.claim.sub','e6420000-0000-4000-8000-000000000001',true);
SELECT set_config('request.jwt.claims',
  '{"sub":"e6420000-0000-4000-8000-000000000001","role":"authenticated"}',true);
SET LOCAL ROLE authenticated;

SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_accounts),
  1,
  'customer can see exactly their own wallet account'
);
SELECT extensions.is(
  (SELECT balance_paise FROM public.customer_wallet_accounts),
  1200::bigint,
  'customer cannot read another customer wallet balance'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions),
  1,
  'customer can see exactly their own wallet ledger entries'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions
   WHERE customer_id='e6420000-0000-4000-8000-000000000002'),
  0,
  'customer cannot query another customer wallet transactions'
);
SELECT extensions.is(
  (SELECT count(*)::integer FROM public.customer_wallet_transactions
   WHERE wallet_account_id='e6420000-0000-4000-8000-000000000012'),
  0,
  'another customer wallet account identifier reveals no ledger rows'
);
SELECT extensions.ok(
  NOT has_table_privilege('authenticated','public.customer_wallet_transactions','INSERT')
  AND NOT has_table_privilege('authenticated','public.customer_wallet_transactions','UPDATE')
  AND NOT has_table_privilege('authenticated','public.customer_wallet_transactions','DELETE'),
  'wallet ledger remains read-only to authenticated customers'
);

RESET ROLE;
SELECT * FROM extensions.finish();
ROLLBACK;
