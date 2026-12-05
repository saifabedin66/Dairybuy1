# Dairybuy P4.5 — Inventory Reconciliation Workspace Implementation Plan

> **For agentic workers:** Use `superpowers:executing-plans` to implement this plan task-by-task. Each task has a CI gate.

**Goal:** Let the Primary Admin inspect stock-counter and order-reservation drift using the existing read-only audit RPCs.

**Architecture:** Keep reconciliation in the existing server-rendered `/admin/inventory` route. Call the existing cookie-scoped audit RPCs after `requireAdmin()`, resolve safe SKU and area labels from existing page data, and render bounded read-only findings with a fresh checked-at time. No inventory repair action or database mutation is added.

**Tech Stack:** Next.js 16 Server Components, Supabase RPC, PostgreSQL/pgTAP, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-04-dairybuy-p4-inventory-design.md` (P4.5).

## Global Constraints

- Reconciliation is report-only; it must never repair counters, rewrite stock, or delete ledger history.
- Use the cookie-scoped Supabase client and existing Primary Admin guard; do not use service-role access.
- Centrally supplied milk is excluded from physical inventory findings.
- Show bounded results and make truncation visible; never present a failed audit query as a clean audit.
- Existing historical migrations are immutable; this scope should use the existing audit RPCs and add no migration unless tests reveal a security defect.
- CI database tests use disposable local Supabase only; no hosted database writes, merge, or deployment.

## Review Focus

- Audit RPC error or partial failure must be visible and must not render as a clean result.
- Milk inventory anomalies must not appear in physical stock or reservation findings.
- More findings than the display cap must be reported as truncated, not silently treated as complete.
- A non-Admin cannot invoke either audit RPC; an Admin page request cannot bypass `requireAdmin()`.
- Mobile tables and order links must stay within the viewport and link only to existing Admin order details.

---

### Task 1: Add P4.5 regression gates

**Files:**
- Create: `supabase/tests/database/p4_5_inventory_reconciliation_contract.test.sql`
- Create: `supabase/tests/database/p4_5_inventory_reconciliation_behaviour.test.sql`
- Create: `src/lib/services/admin-inventory-audit.test.ts`
- Modify: `e2e/admin-p3-mobile-smoke.spec.ts`
- Modify: `.github/workflows/auth-pr-checks.yml`

- [ ] Add contract assertions for both audit RPC grants, authorization checks, stable read-only definitions, and the stock RPC's private Admin guard.
- [ ] Add disposable fixtures that create stock-counter/ledger drift and reservation-ledger drift; verify each audit reports the expected type and values, and an authenticated non-Admin is denied.
- [ ] Extend the inventory mobile journey to require both audit sections, a fresh checked-at time, no query-error alerts, and no repair controls. Keep the assertion valid whether prior E2E journeys created findings or the page is clean.
- [ ] Unit-test that milk/unknown variants are filtered and results over 100 are visibly capped.
- [ ] Run the focused workflow gates and confirm the new UI assertions fail before implementation while existing audit RPC behavior passes its fixture checks.
- [ ] Commit the regression gates.

### Task 2: Render the report-only reconciliation workspace

**Files:**
- Modify: `src/app/admin/inventory/page.tsx`
- Create: `src/app/admin/inventory/InventoryReconciliation.tsx`
- Create: `src/lib/services/admin-inventory-audit.ts`
- Modify: `src/lib/supabase/types.ts`
- Modify: `e2e/admin-p3-mobile-smoke.spec.ts`

- [ ] Call `audit_inventory_stock` and `audit_inventory_reservations` in parallel using the existing Admin-scoped Supabase client.
- [ ] Resolve variant/product and service-area labels; omit rows whose product type is centrally supplied milk.
- [ ] Render separate stock and reservation sections with anomaly type/severity, SKU, area, relevant order link, counter/ledger values, and detail text.
- [ ] Cap each displayed section at 100 rows and state when additional findings are omitted; show a fresh `Last checked` time.
- [ ] Show section-level query errors as errors, never as empty/clean states; preserve other inventory page content when one audit query fails.
- [ ] Provide clear empty states and no repair or mutation controls.
- [ ] Run targeted DB tests, unit/lint/typecheck/build, and the Admin mobile/browser gate; commit the implementation.

### Task 3: Verify and hand off

- [ ] Run full Auth PR checks (Verify, DB/RBAC, Auth E2E) and storefront performance regression on the exact implementation head; debug and rerun any failure.
- [ ] Update the P4.5 plan with exact passing run URLs, commit SHA, and any review findings.
- [ ] Commit and push the verification record; confirm CI on that final head.
- [ ] Run a final read-only review against the P4.5 review focus.
