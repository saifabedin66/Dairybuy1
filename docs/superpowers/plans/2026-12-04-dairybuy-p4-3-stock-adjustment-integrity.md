# Dairybuy P4.3 — Stock Adjustment Integrity Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Execute one task at a time; each step has a CI gate.

**Goal:** Make stock adjustments safe against invalid SKU scope, oversized changes, negative stock and consumption of reserved units.
**Architecture:** Extend the existing guarded adjustment RPC and append-only audit trail; preserve the current UI and adjustment types.
**Tech Stack:** PostgreSQL, Supabase migrations, pgTAP, Vitest.
**Spec:** `docs/superpowers/specs/2026-12-04-dairybuy-p4-inventory-design.md`

## Global Constraints
- Only active, orderable non-milk `grocery_dairy` inventory may be adjusted.
- Spoilage/damage are positive input quantities converted to negative deltas.
- Stocktake adjustments are signed and cannot make on-hand lower than reserved.
- Same-key/same-payload replay is a no-op; changed payload fails.

## Review Focus
- Direct RPC calls cannot adjust milk or inactive/unorderable products.
- Quantity magnitude is bounded to 1,000,000 units at the database boundary.
- Concurrent adjustments serialize on the inventory row.
- No adjustment can make `available_stock < 0` or `available_stock < reserved_stock`.
- Ledger movement history cannot be updated or deleted.

---

### Task 1: Add adjustment behaviour tests

**Files:**
- Create: `supabase/tests/database/p4_3_inventory_adjustment_contract.test.sql`
- Create: `supabase/tests/database/p4_3_inventory_adjustment_behaviour.test.sql`
- Modify: `.github/workflows/auth-pr-checks.yml`

- [x] Test successful spoilage, damage and signed stocktake movements.
- [x] Test rejection of milk, inactive/unorderable SKU, zero quantity and quantity magnitude above 1,000,000.
- [x] Test rejection when a negative stocktake would consume reserved stock.
- [x] Test identical replay and changed-payload idempotency rejection.
- [x] Test non-Admin denial and immutable movement update/delete denial.
- [ ] Run the test-only CI gate and confirm the boundary assertions fail before implementation. The test-only commit's CI run was cancelled when implementation was pushed; final assertions passed after implementation on exact head `007d332`.

### Task 2: Enforce adjustment invariants

**Files:**
- Create: `supabase/migrations/20261205110000_p4_3_enforce_inventory_adjustment_scope.sql`

- [x] Add active, orderable `grocery_dairy` product/variant checks inside `private.adjust_inventory_stock(uuid,text,integer,text,text,uuid)`.
- [x] Reject quantity magnitude above 1,000,000 in SQL, matching the server-side parser.
- [x] Preserve the inventory row `FOR UPDATE`, actor-scoped idempotency, fingerprint check, reserved-stock floor, adjustment header and immutable movement append.
- [x] Add a guarded migration anchor and fail if the expected function body has drifted.

### Task 3: Verify and commit

- [x] Run focused adjustment pgTAP, existing inventory contract, all database/RBAC checks, lint, typecheck, unit tests and build.
- [x] Commit as `fix: enforce inventory adjustment invariants in database` (`6ffbe3c`), then align contract assertions (`007d332`).
- [x] Verify exact-head Auth PR checks and performance workflow at `007d332`: both succeeded.
