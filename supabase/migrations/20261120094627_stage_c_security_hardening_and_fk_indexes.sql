-- Stage C: harden private helper execution, optimize two RLS policies,
-- and add indexes for all foreign keys reported by the hosted-dev advisor.
BEGIN;

REVOKE EXECUTE ON FUNCTION private.has_staff_permission(public.staff_permission_enum) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION private.is_admin_or_owner() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION private.is_owner() FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION private.is_staff() FROM PUBLIC, anon;

ALTER POLICY subscription_item_vendor_changes_read
ON public.subscription_item_vendor_changes
USING (
  EXISTS (
    SELECT 1
    FROM public.subscriptions AS s
    WHERE s.id = subscription_item_vendor_changes.subscription_id
      AND (
        s.customer_id = (SELECT auth.uid())
        OR (SELECT private.is_admin_or_owner())
        OR (SELECT private.is_staff())
      )
  )
);

ALTER POLICY subscription_lifecycle_events_read
ON public.subscription_lifecycle_events
USING (
  EXISTS (
    SELECT 1
    FROM public.subscriptions AS s
    WHERE s.id = subscription_lifecycle_events.subscription_id
      AND (
        s.customer_id = (SELECT auth.uid())
        OR (SELECT private.is_admin_or_owner())
        OR (SELECT private.is_staff())
      )
  )
);

CREATE INDEX IF NOT EXISTS idx_cod_collection_adjustments_created_by
  ON public.cod_collection_adjustments (created_by);
CREATE INDEX IF NOT EXISTS idx_cod_collections_rejected_by_manager_id
  ON public.cod_collections (rejected_by_manager_id);
CREATE INDEX IF NOT EXISTS idx_delivery_assignment_orders_assigned_by
  ON public.delivery_assignment_orders (assigned_by);
CREATE INDEX IF NOT EXISTS idx_delivery_cash_handover_adjustments_created_by
  ON public.delivery_cash_handover_adjustments (created_by);
CREATE INDEX IF NOT EXISTS idx_delivery_cash_handovers_delivery_slot_id
  ON public.delivery_cash_handovers (delivery_slot_id);
CREATE INDEX IF NOT EXISTS idx_delivery_cash_handovers_reviewed_by
  ON public.delivery_cash_handovers (reviewed_by);
CREATE INDEX IF NOT EXISTS idx_delivery_cash_handovers_submitted_by
  ON public.delivery_cash_handovers (submitted_by);
CREATE INDEX IF NOT EXISTS idx_inventory_receipt_items_product_variant_id
  ON public.inventory_receipt_items (product_variant_id);
CREATE INDEX IF NOT EXISTS idx_orders_subscription_id
  ON public.orders (subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscription_item_vendor_changes_created_by
  ON public.subscription_item_vendor_changes (created_by);
CREATE INDEX IF NOT EXISTS idx_subscription_item_vendor_changes_new_vendor_id
  ON public.subscription_item_vendor_changes (new_vendor_id);
CREATE INDEX IF NOT EXISTS idx_subscription_item_vendor_changes_old_vendor_id
  ON public.subscription_item_vendor_changes (old_vendor_id);
CREATE INDEX IF NOT EXISTS idx_subscription_item_vendor_changes_subscription_id
  ON public.subscription_item_vendor_changes (subscription_id);
CREATE INDEX IF NOT EXISTS idx_subscription_lifecycle_events_actor_id
  ON public.subscription_lifecycle_events (actor_id);
CREATE INDEX IF NOT EXISTS idx_subscription_skip_records_created_by
  ON public.subscription_skip_records (created_by);

COMMIT;
