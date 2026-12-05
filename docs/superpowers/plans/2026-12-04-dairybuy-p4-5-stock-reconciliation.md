# Dairybuy P4.5 — Stock Reconciliation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Execute one task at a time; each step has a CI gate.

**Goal:** Surface read-only physical-stock and reservation-ledger discrepancies in the Primary Admin inventory workspace.
**Architecture:** Reuse the existing `audit_inventory_stock()` and `audit_inventory_reservations()` RPCs; add fixture-backed tests and a report-only UI section. No repair path.
**Tech Stack:** PostgreSQL, Supabase RPC, pgTAP, Next.js Server Components, Vitest.
**Spec:** `docs/superpowers/specs/2026-12-04-dairybuy-p4-inventory-design.md`

## Global Constraints
- Reconciliation is read-only and must never alter counters or ledger history.
- Preserve non-milk physical-stock scope and existing RLS/Admin authorization.
- Display raw units and clear anomaly categories; do not silently hide discrepancies.
- No automatic repair, no direct SQL update and no service-role shortcut.

## Review Focus
- On-hand mismatch is reported when counter differs from receipt/adjustment/fulfilment ledger.
- Reserved mismatch is reported when counter differs from reservation/release/fulfilment ledger.
- Negative free stock is reported.
- Per-order anomalies include negative balances, active order without reservation, terminal order with non-zero balance and duplicate lifecycle movements.
- Non-Admin execution is denied; report calls do not mutate any rows.

---

### Task 1: Add reconciliation behaviour tests

**Files:**
- Create: `supabase/tests/database/p4_5_inventory_reconciliation_behaviour.test.sql`

- [ ] Create disposable inventory/order fixtures and deliberately introduce counter-vs-ledger drift inside the test transaction.
- [ ] Assert `audit_inventory_stock()` reports on-hand mismatch, reserved mismatch and negative free stock.
- [ ] Assert `audit_inventory_reservations()` reports terminal-order residual reservation, active-order missing reservation, negative balance and duplicate movement cases.
- [ ] Snapshot counters/movement rows before and after audit calls; assert unchanged.
- [ ] Assert a customer identity is denied and the Primary Admin can read findings.
- [ ] Run focused pgTAP and confirm RED before UI changes.

### Task 2: Add the Admin reconciliation report

**Files:**
- Modify: `src/app/admin/inventory/page.tsx`
- Create: `src/components/admin/inventory/InventoryReconciliation.tsx` only if the page needs a focused component.

- [ ] Call both existing audit RPCs from the authorized server page.
- [ ] Show a clear clean state when there are no findings; otherwise show category, SKU, service area, recorded vs ledger units and detail.
- [ ] Keep the section read-only; no "fix", "sync", "repair" or direct stock-edit action.
- [ ] Keep error handling fail-closed and avoid exposing SQL messages.

### Task 3: Verify and commit

- [ ] Run reconciliation pgTAP, all inventory database tests, lint, typecheck, unit tests and build.
- [ ] Commit as `feat: surface inventory ledger reconciliation in admin`.
