-- P6.4-A: additive schema foundation for package-prepaid subscriptions and
-- approval-gated, non-withdrawable customer wallet refunds.
--
-- Existing subscriptions are explicitly kept on the legacy per-delivery model.
-- New checkout code opts into prepaid_package_cod in a later P6.4 migration.
-- No historical payment rows are rewritten here.

BEGIN;

ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS billing_model text NOT NULL DEFAULT 'legacy_per_delivery';

ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS chk_subscriptions_billing_model;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT chk_subscriptions_billing_model
  CHECK (billing_model IN ('legacy_per_delivery','prepaid_package_cod'));

COMMENT ON COLUMN public.subscriptions.billing_model IS
'legacy_per_delivery preserves subscriptions created before P6.4; prepaid_package_cod is the owner-approved full-package COD collection model for new subscriptions.';

CREATE TABLE IF NOT EXISTS public.subscription_day_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  delivery_date date NOT NULL,
  allocated_amount_paise integer NOT NULL CHECK (allocated_amount_paise >= 0),
  refunded_amount_paise integer NOT NULL DEFAULT 0 CHECK (refunded_amount_paise >= 0),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled','delivered','cancelled','partially_refunded','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subscription_day_refund_not_over_allocated
    CHECK (refunded_amount_paise <= allocated_amount_paise),
  CONSTRAINT uq_subscription_day_allocation UNIQUE (subscription_id,delivery_date)
);

CREATE INDEX IF NOT EXISTS idx_subscription_day_allocations_subscription_date
  ON public.subscription_day_allocations(subscription_id,delivery_date);

COMMENT ON TABLE public.subscription_day_allocations IS
'Immutable checkout-time per-day package amount allocations in integer paise. Refundable amounts are bounded by each day allocation; legacy subscriptions have no rows.';

CREATE TABLE IF NOT EXISTS public.subscription_package_cash_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL UNIQUE REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE RESTRICT,
  amount_collected_paise integer NOT NULL CHECK (amount_collected_paise > 0),
  recorded_by_admin_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  idempotency_key uuid NOT NULL UNIQUE,
  receipt_reference text,
  collection_notes text,
  collected_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subscription_package_collection_text
    CHECK ((receipt_reference IS NULL OR length(receipt_reference) <= 120)
       AND (collection_notes IS NULL OR length(collection_notes) <= 500))
);

COMMENT ON TABLE public.subscription_package_cash_collections IS
'One authoritative full-package COD collection per new prepaid subscription, recorded by the Primary Admin after first-delivery cash is received. Not a per-delivery receivable.';

CREATE TABLE IF NOT EXISTS public.customer_wallet_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE RESTRICT,
  balance_paise bigint NOT NULL DEFAULT 0 CHECK (balance_paise >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.customer_wallet_accounts IS
'Internal non-withdrawable Dairybuy wallet. Balance is maintained only by trusted wallet transaction RPCs.';

CREATE TABLE IF NOT EXISTS public.customer_wallet_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_account_id uuid NOT NULL REFERENCES public.customer_wallet_accounts(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  direction text NOT NULL CHECK (direction IN ('credit','debit')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  source_type text NOT NULL CHECK (source_type IN ('subscription_refund','order_payment')),
  source_id uuid NOT NULL,
  idempotency_key uuid NOT NULL UNIQUE,
  description text NOT NULL CHECK (length(btrim(description)) BETWEEN 1 AND 300),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_wallet_transactions_customer_created
  ON public.customer_wallet_transactions(customer_id,created_at DESC,id DESC);

CREATE INDEX IF NOT EXISTS idx_customer_wallet_transactions_source
  ON public.customer_wallet_transactions(source_type,source_id);

COMMENT ON TABLE public.customer_wallet_transactions IS
'Append-only wallet ledger. Credits from subscription refunds and future debits for Dairybuy orders only; no withdrawal source type exists.';

CREATE TABLE IF NOT EXISTS public.subscription_refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  payment_id uuid NOT NULL REFERENCES public.payments(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  requested_amount_paise integer NOT NULL CHECK (requested_amount_paise > 0),
  eligible_amount_paise integer NOT NULL CHECK (eligible_amount_paise > 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','approved','rejected')),
  customer_reason text,
  idempotency_key uuid NOT NULL UNIQUE,
  reviewed_by_admin_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  decision_reason text,
  wallet_transaction_id uuid UNIQUE REFERENCES public.customer_wallet_transactions(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subscription_refund_request_amount
    CHECK (requested_amount_paise <= eligible_amount_paise),
  CONSTRAINT chk_subscription_refund_decision
    CHECK (
      (status='pending' AND reviewed_by_admin_id IS NULL AND reviewed_at IS NULL AND wallet_transaction_id IS NULL)
      OR
      (status='rejected' AND reviewed_by_admin_id IS NOT NULL AND reviewed_at IS NOT NULL AND wallet_transaction_id IS NULL)
      OR
      (status='approved' AND reviewed_by_admin_id IS NOT NULL AND reviewed_at IS NOT NULL AND wallet_transaction_id IS NOT NULL)
    ),
  CONSTRAINT chk_subscription_refund_reason_lengths
    CHECK ((customer_reason IS NULL OR length(customer_reason) <= 300)
       AND (decision_reason IS NULL OR length(btrim(decision_reason)) BETWEEN 1 AND 500))
);

CREATE INDEX IF NOT EXISTS idx_subscription_refund_requests_status_created
  ON public.subscription_refund_requests(status,created_at DESC);

CREATE INDEX IF NOT EXISTS idx_subscription_refund_requests_customer_created
  ON public.subscription_refund_requests(customer_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.subscription_refund_request_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  refund_request_id uuid NOT NULL REFERENCES public.subscription_refund_requests(id) ON DELETE RESTRICT,
  day_allocation_id uuid NOT NULL REFERENCES public.subscription_day_allocations(id) ON DELETE RESTRICT,
  allocated_refund_paise integer NOT NULL CHECK (allocated_refund_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_subscription_refund_request_day UNIQUE (refund_request_id,day_allocation_id)
);

CREATE INDEX IF NOT EXISTS idx_subscription_refund_request_days_allocation
  ON public.subscription_refund_request_days(day_allocation_id);

COMMENT ON TABLE public.subscription_refund_request_days IS
'Reserves requested refund value against exact cancelled, undelivered subscription days. Pending requests reserve value against concurrent over-refunds; rejected requests release it.';

-- Exposed tables are read-only to authenticated users. All writes are reserved
-- for narrowly scoped SECURITY DEFINER RPCs added in later P6.4 steps.
ALTER TABLE public.subscription_day_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_package_cash_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_wallet_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_wallet_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_refund_request_days ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS p6_4_subscription_day_allocations_select ON public.subscription_day_allocations;
CREATE POLICY p6_4_subscription_day_allocations_select
  ON public.subscription_day_allocations FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.id=subscription_day_allocations.subscription_id
        AND (s.customer_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()))
    )
  );

DROP POLICY IF EXISTS p6_4_subscription_package_cash_admin_select ON public.subscription_package_cash_collections;
CREATE POLICY p6_4_subscription_package_cash_admin_select
  ON public.subscription_package_cash_collections FOR SELECT TO authenticated
  USING ((SELECT private.is_admin_or_owner()));

DROP POLICY IF EXISTS p6_4_wallet_accounts_select_own ON public.customer_wallet_accounts;
CREATE POLICY p6_4_wallet_accounts_select_own
  ON public.customer_wallet_accounts FOR SELECT TO authenticated
  USING (customer_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()));

DROP POLICY IF EXISTS p6_4_wallet_transactions_select_own ON public.customer_wallet_transactions;
CREATE POLICY p6_4_wallet_transactions_select_own
  ON public.customer_wallet_transactions FOR SELECT TO authenticated
  USING (customer_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()));

DROP POLICY IF EXISTS p6_4_subscription_refund_requests_select_own ON public.subscription_refund_requests;
CREATE POLICY p6_4_subscription_refund_requests_select_own
  ON public.subscription_refund_requests FOR SELECT TO authenticated
  USING (customer_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()));

DROP POLICY IF EXISTS p6_4_subscription_refund_request_days_select_own ON public.subscription_refund_request_days;
CREATE POLICY p6_4_subscription_refund_request_days_select_own
  ON public.subscription_refund_request_days FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.subscription_refund_requests r
      WHERE r.id=subscription_refund_request_days.refund_request_id
        AND (r.customer_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()))
    )
  );

REVOKE ALL ON TABLE public.subscription_day_allocations,
  public.subscription_package_cash_collections,
  public.customer_wallet_accounts,
  public.customer_wallet_transactions,
  public.subscription_refund_requests,
  public.subscription_refund_request_days
FROM PUBLIC,anon,authenticated,service_role;

GRANT SELECT ON TABLE public.subscription_day_allocations,
  public.customer_wallet_accounts,
  public.customer_wallet_transactions,
  public.subscription_refund_requests,
  public.subscription_refund_request_days
TO authenticated;
GRANT SELECT ON TABLE public.subscription_package_cash_collections
TO authenticated;

COMMIT;
