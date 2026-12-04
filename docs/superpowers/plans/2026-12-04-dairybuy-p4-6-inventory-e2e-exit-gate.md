# Dairybuy P4.6 — Inventory End-to-End and Exit Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Execute one task at a time; this is the final P4 integration gate.

**Goal:** Prove the complete physical-stock lifecycle from Admin receipt through customer order reservation and release/fulfilment to clean reconciliation.
**Architecture:** Use disposable local Supabase fixtures and the real browser journey; keep storefront stock presentation unchanged and run all relevant existing CI gates.
**Tech Stack:** Playwright, Supabase CLI, pgTAP, Vitest, GitHub Actions, Node.js 22.
**Spec:** `docs/superpowers/specs/2026-12-04-dairybuy-p4-inventory-design.md`

## Global Constraints
- Tests run only against disposable local Supabase and the checked-out PR SHA.
- No production credentials, hosted project refs, remote flags or service-role access in browser code.
- Preserve one Primary Admin identity and existing COD/payment separation.
- Do not merge or deploy.

## Review Focus
- A real receipt increases on-hand and appends exactly one immutable receipt movement per SKU.
- A customer COD order reserves non-milk stock atomically; milk does not reserve physical stock.
- Cancellation releases reservation exactly once; fulfilment consumes on-hand/reserved exactly once.
- Concurrent last-unit reservations never oversell and lock ordering does not deadlock.
- Admin mobile workspace has no horizontal overflow and customer access is denied.

---

### Task 1: Add the Admin inventory browser journey

**Files:**
- Create: `e2e/admin-p4-inventory.spec.ts`
- Modify: `.github/workflows/auth-pr-checks.yml`

- [ ] Use the workflow's canonical disposable Primary Admin fixture; do not create a second Admin identity.
- [ ] Receive a real non-milk SKU through the Admin UI and assert the receipt number and on-hand counter.
- [ ] Create a customer COD order for the SKU and assert active reservation visibility and free-to-allocate count.
- [ ] Cancel before the configured cutoff and assert the reservation is released once; add a fulfilment case if the fixture can do so without crossing unrelated P3 state.
- [ ] Verify reconciliation is clean after the lifecycle.
- [ ] Verify ordinary customer is denied from `/admin/inventory`; check the 390px viewport for overflow and visible controls.

### Task 2: Run the final P4 gate

- [ ] Run all focused inventory pgTAP tests, inventory concurrency harness, all existing database/RBAC tests, unit tests, lint, TypeScript, production build, Auth/Admin E2E and storefront performance.
- [ ] Confirm Verify, Database/RBAC, Auth E2E and Performance all succeeded on the exact same PR head SHA.
- [ ] Review the complete P4 diff for RLS, SECURITY DEFINER, search_path, idempotency, ledger immutability, no customer PII, no service-role shortcut and no production side effects.
- [ ] Commit as `test: verify dairybuy inventory lifecycle end to end`.
