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
- Modify: `e2e/cod-customer-journey.spec.ts`
- Modify: `.github/workflows/auth-pr-checks.yml`

- [x] Use the workflow's canonical disposable Primary Admin fixture; do not create a second Admin identity.
- [x] Receive 50 real non-milk units through the Admin UI; assert the receipt succeeds and its number is shown.
- [x] Reuse the existing COD browser lifecycle: place orders through the storefront, verify reservation in Admin, cancel before cutoff, and assert the released balance is zero; fulfil the second order.
- [x] Assert post-fulfilment stock/reservation reconciliation is clean and database fixture counts match the receipt and two order movements.
- [x] Customer denial is covered by the existing complete Admin route tree E2E; existing Admin mobile smoke checks 390px overflow and controls.

### Task 2: Run the final P4 gate

- [x] Run all focused inventory pgTAP tests, inventory concurrency harness, all existing database/RBAC tests, unit tests, lint, TypeScript, production build, Auth/Admin E2E and storefront performance.
- [x] Confirm Verify, Database/RBAC, Auth E2E and Performance all succeeded on the exact same PR head SHA.
- [x] Review the complete P4 diff for RLS, SECURITY DEFINER, search_path, idempotency, ledger immutability, no customer PII, no service-role shortcut and no production side effects.
- [x] Commit as `test: verify dairybuy inventory lifecycle end to end`.

P4.6 is complete. The final CI inventory assertion verifies exactly one receipt, receipt item, receipt movement, cancellation release and fulfilment movement, plus one inventory row with 49 on hand and zero reserved. Verify, Database/RBAC, Auth E2E and storefront performance passed together on commit `9b07777` (`9b07777c81a5b0ec90892fed9f5c2fb5d2aab208`). No merge or deployment was performed.
