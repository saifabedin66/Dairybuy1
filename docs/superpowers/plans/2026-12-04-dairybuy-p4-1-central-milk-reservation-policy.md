# Dairybuy P4.1 — Central Milk Reservation Policy Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Execute one task at a time; each step has a CI gate.
 
**Goal:** Ensure milk-only subscription deliveries never reserve physical inventory, matching the approved centrally supplied milk rule.
**Architecture:** Add a forward migration that safely replaces the subscription delivery generator's stale inventory-reservation block. Keep subscription generation, vendor snapshots, order snapshots and payment gates unchanged.
**Tech Stack:** PostgreSQL, Supabase migrations, pgTAP, GitHub Actions.
**Spec:** `docs/superpowers/specs/2026-12-04-dairybuy-p4-inventory-design.md`

## Global Constraints
- Milk products are centrally supplied; only non-milk `grocery_dairy` SKUs use physical inventory.
- Historical migrations are immutable; add a forward migration.
- Keep service-role-only subscription generation and existing payment verification gates.
- No hosted DB writes, production migration, merge or deployment.

## Review Focus
- A generated subscription delivery must still create the order and immutable order-item snapshots.
- Subscription generation must not change `inventory.available_stock` or `inventory.reserved_stock`.
- Subscription generation must not append `order_reservation` movements for milk.
- Replays and skipped deliveries must retain current idempotent behaviour.
- Only verified, active, prepaid subscriptions remain eligible.

---

### Task 1: Add a regression contract for centrally supplied milk

**Files:**
- Create: `supabase/tests/database/p4_1_central_milk_no_physical_reservation.test.sql`
- Modify: `supabase/tests/database/stage_b3_subscription_operations_contract.test.sql`
- Modify: `.github/workflows/auth-pr-checks.yml`

- [ ] Write assertions that the subscription generator retains its verified-payment and active-subscription gates but no longer reads or writes `public.inventory` or `public.inventory_movements`.
- [ ] Add a fixture-backed generator case if the existing subscription fixtures support it: generated milk order and order items exist, while inventory counters and reservation movement count remain unchanged.
- [ ] Run `supabase test db supabase/tests/database/p4_1_central_milk_no_physical_reservation.test.sql` on disposable local Supabase and confirm RED before implementation.
- [ ] Wire the test into the `database-rbac` job.

### Task 2: Remove the stale subscription inventory reservation

**Files:**
- Create: `supabase/migrations/20261204170000_p4_1_central_milk_no_physical_reservation.sql`

- [ ] Use a guarded migration anchor against the current `private.generate_subscription_deliveries(date)` definition; abort if the expected old reservation block is not found exactly once.
- [ ] Remove only the loop that locks `public.inventory`, increments `reserved_stock` and inserts `order_reservation` movements.
- [ ] Preserve delivery creation, order/item snapshots, vendor-change resolution, subscription advancement and service-role-only grants.
- [ ] Run the focused pgTAP test and existing Stage B3 contract test; both must pass.

### Task 3: Verify and commit

- [ ] Run all database/RBAC tests and the full Auth PR workflow on the task SHA.
- [ ] Inspect the migration diff to confirm no payment, delivery status, order snapshot or vendor logic changed.
- [ ] Commit as `fix: exclude centrally supplied milk from physical stock reservations`.
