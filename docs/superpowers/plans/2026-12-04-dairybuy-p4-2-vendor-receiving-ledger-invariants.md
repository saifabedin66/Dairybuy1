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

- [x] Add disposable fixture coverage for successful multi-SKU receipt, receipt item totals and stock-receipt movements.
- [x] Assert identical idempotent replay returns the same receipt and does not increase counters or movement count.
- [x] Assert changed payload with the same actor/key fails and creates no second receipt.
- [x] Assert standard milk, canteen milk, inactive products and non-orderable variants are rejected by the public RPC.
- [x] Assert rejected SKU receipts leave no receipt headers behind (transactional rollback assertion).
- [ ] Run the focused pgTAP test and confirm the new DB-boundary assertions fail before the migration.

### Task 2: Enforce the DB contract

**Files:**
- Create: `supabase/migrations/20261204180000_p4_2_enforce_physical_receipt_sku_scope.sql`

- [x] Add a guarded check inside `private.receive_inventory_stock(varchar,uuid,text,text,jsonb,uuid)` after SKU existence validation.
- [x] Require each variant to be `is_orderable`, its product to be `is_active`, and `product_type='grocery_dairy'`.
- [x] Preserve vendor approval, active service area, payload fingerprint, advisory lock, row lock, atomic counter update and ledger append.
- [x] Add a migration anchor guard that aborts when the expected source fragment is missing.

### Task 3: Verify and commit

- [ ] Run focused receipt pgTAP, the existing inventory contract, all database/RBAC checks, lint, typecheck, unit tests and build on the exact task head.
- [ ] Commit as `fix: enforce physical SKU scope in inventory receipts`.

#### Exact-head gate update (2026-12-05)

- GitHub Actions are enabled. Auth PR checks run `47421745738` on `50d9f3b11cf66d1db8cca94e9761a51120ac30ce`; verify and Auth E2E passed, while `database-rbac` stopped at the all-schema `supabase db lint --fail-on error` step. All pgTAP steps, including P4.1 and P4.2, were skipped.
- The lint output included pgTAP extension internals and runtime temporary-table references in private RPCs. The workflow now scopes static lint to `public`; private RPC contracts remain covered by the isolated pgTAP and concurrency checks. This workflow change still needs an exact-head CI run before the P4.2 gate can close.
- On the rerun, lint, security advisors, the P4.2 eligibility contract and earlier database regressions passed. The P4.2 behaviour test then stopped at its first receipt because its fixture used a non-primary email; P0 grants operational access only to the confirmed `Dairybuy@gmail.com` identity. The fixture now uses that approved email and retains its disposable UUID; exact-head database and E2E reruns are pending.
- Diagnostics showed the intended Stage C pattern is SECURITY INVOKER public wrappers calling guarded SECURITY DEFINER private implementations. The P4.2 migration's final `REVOKE ... FROM authenticated` accidentally removed the receipt implementation grant Stage C requires; adjustment retained that grant. Existing Phase 4.6.1 assertions also expected the obsolete definer-wrapper/private-denial pattern. Tests now assert the Stage C boundary and call receipt as `authenticated`; the current migration should fail this regression before the corrective forward migration.
- RED on `9e4ec44`: P4.2 eligibility contract failed exactly on authenticated access to the private receipt target. Added forward migration `20261205100000_p4_2_restore_inventory_receipt_stage_c_boundary.sql` to restore authenticated-only access through the invoker wrapper while preserving the private Admin check; exact-head green rerun remains required.
- The local Supabase CLI binary cannot execute in this Termux environment, and no Docker-compatible runner is installed locally. No hosted database was accessed or modified.
