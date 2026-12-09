-- P8.2-B: settlement ledger, separate surcharge collection and dedicated cash handover records.
-- No package order/payment total is changed by these tables.
BEGIN;

CREATE TABLE public.subscription_vendor_change_settlements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  subscription_item_id uuid NOT NULL REFERENCES public.subscription_items(id) ON DELETE RESTRICT,
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  old_vendor_id varchar(100) NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  new_vendor_id varchar(100) NOT NULL REFERENCES public.vendors(id) ON DELETE RESTRICT,
  effective_from date NOT NULL,
  collection_delivery_date date,
  old_product_price_paise integer NOT NULL CHECK (old_product_price_paise > 0),
  new_product_price_paise integer NOT NULL CHECK (new_product_price_paise > 0),
  old_delivery_fee_candidate_paise integer NOT NULL DEFAULT 0
    CHECK (old_delivery_fee_candidate_paise >= 0),
  new_delivery_fee_candidate_paise integer NOT NULL DEFAULT 0
    CHECK (new_delivery_fee_candidate_paise >= 0),
  old_basket_delivery_fee_paise integer NOT NULL DEFAULT 0
    CHECK (old_basket_delivery_fee_paise >= 0),
  new_basket_delivery_fee_paise integer NOT NULL DEFAULT 0
    CHECK (new_basket_delivery_fee_paise >= 0),
  quantity integer NOT NULL CHECK (quantity > 0),
  eligible_delivery_count integer NOT NULL CHECK (eligible_delivery_count > 0),
  difference_per_delivery_paise bigint NOT NULL CHECK (difference_per_delivery_paise <> 0),
  total_difference_paise bigint NOT NULL CHECK (total_difference_paise <> 0),
  settlement_direction text NOT NULL
    CHECK (settlement_direction IN ('customer_pays','wallet_credit')),
  status text NOT NULL
    CHECK (status IN (
      'pending_collection','pending_admin_approval','collected','disputed',
      'approved','rejected','activated','cancelled'
    )),
  idempotency_key uuid NOT NULL UNIQUE,
  request_fingerprint text NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{32}$'),
  created_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_by_admin_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  decision_reason text CHECK (
    decision_reason IS NULL OR pg_catalog.length(pg_catalog.btrim(decision_reason)) BETWEEN 1 AND 500
  ),
  wallet_transaction_id uuid UNIQUE
    REFERENCES public.customer_wallet_transactions(id) ON DELETE RESTRICT,
  vendor_change_id uuid UNIQUE
    REFERENCES public.subscription_item_vendor_changes(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subscription_vendor_change_settlement_vendors
    CHECK (old_vendor_id<>new_vendor_id),
  CONSTRAINT chk_subscription_vendor_change_collection_precedes_activation
    CHECK (collection_delivery_date IS NULL OR collection_delivery_date<effective_from),
  CONSTRAINT chk_subscription_vendor_change_settlement_direction
    CHECK (
      (settlement_direction='customer_pays' AND difference_per_delivery_paise>0
        AND total_difference_paise>0 AND collection_delivery_date IS NOT NULL
        AND wallet_transaction_id IS NULL)
      OR
      (settlement_direction='wallet_credit' AND difference_per_delivery_paise<0
        AND total_difference_paise<0 AND collection_delivery_date IS NULL)
    ),
  CONSTRAINT chk_subscription_vendor_change_settlement_review
    CHECK (
      (status IN ('pending_collection','collected','disputed','pending_admin_approval','cancelled')
        AND reviewed_by_admin_id IS NULL AND reviewed_at IS NULL)
      OR
      (status IN ('approved','rejected','activated')
        AND (
          (settlement_direction='customer_pays' AND status='activated'
            AND reviewed_by_admin_id IS NULL AND reviewed_at IS NULL)
          OR
          (settlement_direction='wallet_credit' AND reviewed_by_admin_id IS NOT NULL
            AND reviewed_at IS NOT NULL
            AND ((status='rejected' AND wallet_transaction_id IS NULL)
              OR (status IN ('approved','activated') AND wallet_transaction_id IS NOT NULL)))
        ))
    )
);

CREATE INDEX idx_subscription_vendor_change_settlements_customer_created
  ON public.subscription_vendor_change_settlements(customer_id,created_at DESC);
CREATE INDEX idx_subscription_vendor_change_settlements_status_created
  ON public.subscription_vendor_change_settlements(status,created_at DESC);
CREATE INDEX idx_subscription_vendor_change_settlements_subscription
  ON public.subscription_vendor_change_settlements(subscription_id,effective_from);
CREATE UNIQUE INDEX uq_subscription_vendor_change_pending_item
  ON public.subscription_vendor_change_settlements(subscription_item_id)
  WHERE status IN ('pending_collection','pending_admin_approval','collected','disputed');
CREATE UNIQUE INDEX uq_subscription_vendor_change_active_effective_date
  ON public.subscription_vendor_change_settlements(subscription_item_id,effective_from)
  WHERE status NOT IN ('rejected','cancelled');

COMMENT ON TABLE public.subscription_vendor_change_settlements IS
'Immutable vendor and price snapshot plus controlled settlement state for subscription vendor repricing. Package COD order/payment totals are never rewritten.';

CREATE TABLE public.subscription_vendor_change_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settlement_id uuid NOT NULL UNIQUE
    REFERENCES public.subscription_vendor_change_settlements(id) ON DELETE RESTRICT,
  subscription_id uuid NOT NULL REFERENCES public.subscriptions(id) ON DELETE RESTRICT,
  delivery_date date NOT NULL,
  delivery_id uuid REFERENCES public.subscription_deliveries(id) ON DELETE RESTRICT,
  amount_due_paise bigint NOT NULL CHECK (amount_due_paise > 0),
  amount_collected_paise bigint CHECK (amount_collected_paise >= 0),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','collected','disputed','rejected')),
  idempotency_key uuid NOT NULL UNIQUE,
  request_fingerprint text,
  assigned_staff_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  collected_by_staff_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  collected_at timestamptz,
  receipt_reference text CHECK (receipt_reference IS NULL OR pg_catalog.length(receipt_reference)<=120),
  collection_notes text CHECK (collection_notes IS NULL OR pg_catalog.length(collection_notes)<=500),
  reviewed_by_admin_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_reason text CHECK (review_reason IS NULL OR pg_catalog.length(pg_catalog.btrim(review_reason)) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_subscription_vendor_change_collection_state CHECK (
    (status='pending' AND amount_collected_paise IS NULL AND delivery_id IS NULL
      AND assigned_staff_id IS NULL AND collected_by_staff_id IS NULL AND collected_at IS NULL
      AND reviewed_by_admin_id IS NULL AND reviewed_at IS NULL)
    OR
    (status='collected' AND amount_collected_paise=amount_due_paise AND delivery_id IS NOT NULL
      AND assigned_staff_id IS NOT NULL AND collected_by_staff_id=assigned_staff_id
      AND collected_at IS NOT NULL AND reviewed_by_admin_id IS NULL AND reviewed_at IS NULL)
    OR
    (status='disputed' AND amount_collected_paise IS NOT NULL AND delivery_id IS NOT NULL
      AND assigned_staff_id IS NOT NULL AND collected_by_staff_id=assigned_staff_id
      AND collected_at IS NOT NULL)
    OR
    (status='rejected' AND reviewed_by_admin_id IS NOT NULL AND reviewed_at IS NOT NULL)
  ),
  CONSTRAINT chk_subscription_vendor_change_collection_fingerprint CHECK (
    request_fingerprint IS NULL OR request_fingerprint ~ '^[0-9a-f]{32}$'
  )
);

CREATE INDEX idx_subscription_vendor_change_collections_delivery
  ON public.subscription_vendor_change_collections(subscription_id,delivery_date,status);
CREATE INDEX idx_subscription_vendor_change_collections_staff
  ON public.subscription_vendor_change_collections(collected_by_staff_id,collected_at DESC);

COMMENT ON TABLE public.subscription_vendor_change_collections IS
'Separate delivery-linked surcharge cash receivable. It is not a COD order collection and never captures or modifies a package COD payment.';

CREATE TABLE public.subscription_vendor_change_cash_handovers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handover_number text NOT NULL UNIQUE,
  idempotency_key uuid NOT NULL UNIQUE,
  request_fingerprint text NOT NULL CHECK (request_fingerprint ~ '^[0-9a-f]{32}$'),
  staff_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  business_date date NOT NULL,
  delivery_slot_id uuid NOT NULL REFERENCES public.delivery_slots(id) ON DELETE RESTRICT,
  service_area_id uuid NOT NULL REFERENCES public.service_areas(id) ON DELETE RESTRICT,
  expected_amount_paise bigint NOT NULL CHECK (expected_amount_paise > 0),
  received_amount_paise bigint NOT NULL CHECK (received_amount_paise >= 0),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','accepted','disputed')),
  submitted_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by_admin_id uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  review_note text CHECK (review_note IS NULL OR pg_catalog.length(review_note)<=500),
  CONSTRAINT chk_subscription_vendor_change_handover_review_state CHECK (
    (status='submitted' AND reviewed_by_admin_id IS NULL AND reviewed_at IS NULL)
    OR (status IN ('accepted','disputed') AND reviewed_by_admin_id IS NOT NULL AND reviewed_at IS NOT NULL)
  )
);
CREATE INDEX idx_subscription_vendor_change_handovers_staff_date
  ON public.subscription_vendor_change_cash_handovers(staff_id,business_date DESC);

CREATE TABLE public.subscription_vendor_change_cash_handover_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  handover_id uuid NOT NULL
    REFERENCES public.subscription_vendor_change_cash_handovers(id) ON DELETE RESTRICT,
  collection_id uuid NOT NULL UNIQUE
    REFERENCES public.subscription_vendor_change_collections(id) ON DELETE RESTRICT,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_subscription_vendor_change_handover_item UNIQUE(handover_id,collection_id)
);
CREATE INDEX idx_subscription_vendor_change_handover_items_handover
  ON public.subscription_vendor_change_cash_handover_items(handover_id);

COMMENT ON TABLE public.subscription_vendor_change_cash_handovers IS
'Dedicated reconciliation batches for subscription vendor-change surcharge cash; kept separate from one-time COD cash handovers.';
COMMENT ON TABLE public.subscription_vendor_change_cash_handover_items IS
'Links exact subscription vendor-change cash collection records to their dedicated staff handover batch.';

-- Wallet credits from vendor repricing are a distinct append-only ledger source.
ALTER TABLE public.customer_wallet_transactions
  DROP CONSTRAINT IF EXISTS customer_wallet_transactions_source_type_check;
ALTER TABLE public.customer_wallet_transactions
  ADD CONSTRAINT customer_wallet_transactions_source_type_check
  CHECK (source_type IN ('subscription_refund','order_payment','subscription_vendor_change'));

ALTER TABLE public.subscription_vendor_change_settlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_vendor_change_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_vendor_change_cash_handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_vendor_change_cash_handover_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY p8_2_vendor_change_settlements_select
  ON public.subscription_vendor_change_settlements FOR SELECT TO authenticated
  USING (
    customer_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner())
  );

CREATE POLICY p8_2_vendor_change_collections_select
  ON public.subscription_vendor_change_collections FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.subscriptions s
      WHERE s.id=subscription_vendor_change_collections.subscription_id
        AND (s.customer_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()))
    )
    OR EXISTS (
      SELECT 1 FROM public.subscription_deliveries d
      WHERE d.subscription_id=subscription_vendor_change_collections.subscription_id
        AND d.delivery_date=subscription_vendor_change_collections.delivery_date
        AND d.assigned_staff_id=(SELECT auth.uid())
        AND (SELECT private.is_staff())
    )
  );

CREATE POLICY p8_2_vendor_change_handovers_select
  ON public.subscription_vendor_change_cash_handovers FOR SELECT TO authenticated
  USING (staff_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()));

CREATE POLICY p8_2_vendor_change_handover_items_select
  ON public.subscription_vendor_change_cash_handover_items FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.subscription_vendor_change_cash_handovers h
      WHERE h.id=subscription_vendor_change_cash_handover_items.handover_id
        AND (h.staff_id=(SELECT auth.uid()) OR (SELECT private.is_admin_or_owner()))
    )
  );

REVOKE ALL ON TABLE
  public.subscription_vendor_change_settlements,
  public.subscription_vendor_change_collections,
  public.subscription_vendor_change_cash_handovers,
  public.subscription_vendor_change_cash_handover_items
FROM PUBLIC,anon,authenticated,service_role;

GRANT SELECT ON TABLE
  public.subscription_vendor_change_settlements,
  public.subscription_vendor_change_collections,
  public.subscription_vendor_change_cash_handovers,
  public.subscription_vendor_change_cash_handover_items
TO authenticated;

COMMIT;
