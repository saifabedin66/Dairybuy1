# DairyBuy database reconciliation report

Date: 2026-11-26
Repository: aryankhanstudent19-a11y/Dairybuy1
Branch: chore/database-reconciliation-parity

## Executive status

- Source migration files on main at audit: 63.
- Dev migration ledger: 62 records.
- Production migration ledger: 64 records.
- Both hosted databases report 14 current milk vendor price rows, with zero inconsistent active rows.
- Both report delivery fee setting = 0 and the approved delivery windows:
  - Morning 08:00-11:00; order cutoff 07:00; cancellation cutoff 07:30.
  - Evening 17:00-21:00; order cutoff 16:00; cancellation cutoff 16:30.
- COD checkout function uses final catalogue price and zero delivery charge.
- Cart snapshot trigger validates final price and zero delivery charge.
- First-order offer tables, COD redemption logic, and claim-release trigger exist in both databases.

## Migration history drift (not yet normalized)

- Dev has source-equivalent migration logic recorded at versions 20261124154204, 20261125193802, 20261125193820, 20261125193824.
- Production has first-order offer migrations at 20261122170000 and 20261122173000, vendor-contact restriction at 20261124154212, and pricing migrations at 20261125193852, 20261125193856, 20261125193900.
- Dev does not list the two first-order offer migration versions, despite the tables, functions and trigger existing.
- Do not insert fabricated rows into supabase_migrations.schema_migrations or replay these historical migrations. First compare the exact deployed function definitions, table constraints, policies, triggers, grants, and migration checksums against the source SQL. Then resolve with an explicit, reviewed baseline/reconciliation procedure. Keep historical records immutable.

## Applied forward-only performance repair

Migration: add_first_order_offer_vendor_fk_indexes

```sql
CREATE INDEX IF NOT EXISTS idx_first_order_milk_offer_claims_vendor_id
  ON public.first_order_milk_offer_claims (vendor_id);
CREATE INDEX IF NOT EXISTS idx_first_order_milk_offer_selections_vendor_id
  ON public.first_order_milk_offer_selections (vendor_id);
```

Applied successfully to Dev and Production. This addresses the two unindexed vendor foreign keys reported by Supabase Performance Advisor. Existing indexes were not dropped.

## Security review

### RLS-enabled tables with no policies (9, same in Dev and Production)

- cod_collection_adjustments
- delivery_assignment_orders
- delivery_cash_handover_adjustments
- delivery_cash_handover_items
- delivery_cash_handovers
- first_order_milk_offer_claims
- first_order_milk_offer_config
- first_order_milk_offer_selections
- payment_webhook_events

These are service/backend-only tables by design. Direct anon/authenticated grants were absent in the inspected grant listing; the offer tables grant access to service_role only. RLS with no policies is deny-by-default, so do not add broad policies merely to silence the advisor. Re-verify effective grants and security-definer function ownership before changing.

### Authenticated SECURITY DEFINER RPCs (3)

- public.cancel_customer_cod_order(uuid)
- public.create_cod_order(uuid, uuid, date, uuid, text)
- public.transition_one_time_cod_order(uuid, order_status_enum, text)

These are deliberate authenticated API entry points for transactional customer actions. Advisor warns because they are SECURITY DEFINER. Preserve only if their wrappers enforce auth.uid() ownership, allowed state transitions, fixed search_path, and least-privilege grants. A full body-level audit is still required; do not revoke execute blindly because that can break checkout/cancellation.

### Auth configuration

Leaked-password protection is disabled in both projects per Auth Advisor. This is a dashboard Auth configuration item; it has not been changed by SQL. Enable in Supabase Auth settings and verify signup/password update behavior.

## Unused indexes

Advisor reports 72 unused-index findings in Dev and 79 in Production after the new indexes were added. These are informational and may reflect a new/low-traffic database. No indexes were removed. Reassess after representative production query workload and pg_stat_user_indexes observation window; retain FK, uniqueness, constraint-supporting and expected operational indexes.

## Remaining implementation gates

1. Exact source-to-live schema/function/policy/trigger/grant comparison, especially first-order offer migration drift.
2. Full SECURITY DEFINER body audit and automated authorization tests.
3. Enable leaked-password protection through Auth configuration and test.
4. RLS negative tests for customer A/B isolation and service-only operational tables.
5. Checkout regression: standard COD, first-order 250 ml offer cap, duplicate idempotency, cancelled/failed claim release, no extra delivery fee, final-price cart snapshots.
6. Run the complete migration chain on an isolated disposable database from a clean baseline; verify schema and test parity.
7. Production backup/restore checkpoint before any future data/schema destructive operation.
8. Re-run Supabase advisors and full CI after reviewed PR merge.

## Safety record

No customer, cart, order, inventory, migration-history, or historical pricing records were deleted or rewritten during this reconciliation. No unused indexes were dropped. The only live DDL change in this phase was two additive FK indexes on both projects.
