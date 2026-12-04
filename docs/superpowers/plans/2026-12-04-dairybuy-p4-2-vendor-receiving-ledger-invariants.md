# Dairybuy P4.2 — Vendor Receiving and Ledger Invariants Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Execute one task at a time; each step has a CI gate.

**Goal:** Enforce physical SKU eligibility and receipt correctness inside the database, not only in the Admin form.
**Architecture:** Preserve existing receipt tables, RPCs, idempotency, row locking and immutable movements; add narrow DB-side checks and fixture-backed pgTAP behaviour coverage.
**Tech Stack:** PostgreSQL, Supabase migrations, pgTAP, Next.js Server Actions.
**Spec:** `docs/superpowers/specs/2026-12-04-dairybuy-p4-inventory-design.md`

## Global Constraints
- Only active, orderable `grocery_dairy` SKUs may be physically received.
- Keep actor-scoped idempotency and immutable `inventory_movements`.
- Use a single transaction for receipt header, items, inventory counters and movements.
- No direct client table writes or service-role shortcut.

## Review Focus
- Milk/canteen/inactive/unorderable SKUs are rejected even when RPC is called directly.
- Same-key/same-payload receipt replays without duplicate units or movements.
- Same-key/changed-payload receipt fails closed.
- Missing inventory row, unknown SKU, invalid vendor or inactive area rolls back all receipt rows.
- Large quantities and integer monetary overflow fail without partial stock changes.

---

### Task 1: Write receipt behaviour tests

**Files:**
- Create: `supabase/tests/database/p4_2_inventory_receiving_behaviour.test.sql`
- Modify: `supabase/tests/database/phase4_6_1_inventory_receiving_adjustments.test.sql`

- [ ] Add disposable fixture coverage for successful multi-SKU receipt, receipt item totals and stock-receipt movements.
- [ ] Assert identical idempotent replay returns the same receipt and does not increase counters or movement count.
- [ ] Assert changed payload with the same actor/key fails and creates no second receipt.
- [ ] Assert standard milk, canteen milk, inactive products and non-orderable variants are rejected by the public RPC.
- [ ] Assert an invalid line causes complete transaction rollback.
- [ ] Run the focused pgTAP test and confirm the new DB-boundary assertions fail before the migration.

### Task 2: Enforce the DB contract

**Files:**
- Create: `supabase/migrations/20261204180000_p4_2_enforce_physical_receipt_sku_scope.sql`

- [ ] Add a guarded check inside `private.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)` after SKU existence validation.
- [ ] Require each variant to be `is_orderable`, its product to be `is_active`, and `product_type='grocery_dairy'`.
- [ ] Keep the existing vendor approval, active service area, payload fingerprint, advisory lock, row lock, atomic counter update and ledger append unchanged.
- [ ] Use a migration anchor that aborts if the expected source fragment is missing or duplicated.

### Task 3: Verify and commit

- [ ] Run focused receipt pgTAP, the existing 11-assertion contract, all database/RBAC checks, lint, typecheck, unit tests and build.
- [ ] Commit as `fix: enforce physical SKU scope in inventory receipts`.
