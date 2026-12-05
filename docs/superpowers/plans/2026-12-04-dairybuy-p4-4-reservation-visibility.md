# Dairybuy P4.4 — Active Reservation Visibility Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Execute one task at a time; each step has a CI gate.

**Goal:** Let the Primary Admin see which active one-time COD orders reserve each physical non-milk SKU and service-area stock balance.
**Architecture:** Add one read-only, SECURITY INVOKER RPC over the existing movement ledger and order records; render the result in the existing inventory page.
**Tech Stack:** PostgreSQL, Supabase RPC, Next.js Server Components, Vitest/Playwright.
**Spec:** `docs/superpowers/specs/2026-12-04-dairybuy-p4-inventory-design.md`

## Global Constraints
- Physical reservation visibility includes only active non-milk `grocery_dairy` stock.
- Milk subscriptions are centrally supplied and do not reserve physical stock.
- Do not expose customer names, phone numbers, address or other PII in the reservation table.
- Read-only RPC; no service-role client, writes or stock repair.

## Review Focus
- Released/cancelled/delivered orders do not appear as active reservations.
- Duplicate reservation/release movements are aggregated correctly per order and inventory row.
- Zero or negative net reservations are omitted.
- Non-Admin and anonymous users cannot execute or read the RPC.
- Ordering is stable and result volume is bounded.

---

### Task 1: Add the read-only RPC contract test

**Files:**
- Create: `supabase/tests/database/p4_4_inventory_reservation_visibility_contract.test.sql`
- Create: `supabase/tests/database/p4_4_inventory_reservation_visibility_behaviour.test.sql`
- Modify: `.github/workflows/auth-pr-checks.yml`

- [x] Assert the exact RPC signature, SECURITY INVOKER status, empty search_path, authenticated-only execute grant and Primary Admin check.
- [x] Add fixtures for active, released and fulfilled order reservations; assert only positive active non-milk balances are returned.
- [x] Assert no customer PII fields are returned and stable order/date ordering is preserved.
- [x] Run the test and confirm RED before implementation (contract suite failed as expected on test-only commit `a521e2a`).

### Task 2: Implement the RPC

**Files:**
- Create: `supabase/migrations/20261205120000_p4_4_admin_inventory_reservation_visibility.sql`

- [x] Create `public.get_admin_inventory_reservations()` returning inventory/order identifiers, order number, delivery date/slot, snapshot SKU/product labels, service area, active reserved units and order status.
- [x] Aggregate `order_reservation`, `order_reservation_release` and `order_fulfilled` movements by inventory and order reference.
- [x] Restrict to active one-time COD orders and active, orderable `grocery_dairy` variants.
- [x] Use `SECURITY INVOKER SET search_path=''`; check `auth.uid()` and `private.is_admin_or_owner()`; rely on existing RLS for underlying reads.
- [x] Grant execute to authenticated only; revoke from PUBLIC/anon/service_role.
- [x] Contract and fixture behavior gates, database/RBAC, Verify, Auth E2E and performance passed on exact RPC head `92f25df`.

### Task 3: Render the Admin reservation table

**Files:**
- Modify: `src/app/admin/inventory/page.tsx`
- Modify: `src/lib/supabase/types.ts`
- Modify: `e2e/admin-p2-happy-path.spec.ts`
- Modify: `e2e/admin-p3-mobile-smoke.spec.ts`

- [x] Call the RPC with the cookie-scoped Admin Supabase client and fail closed on query error.
- [x] Show order number, date/slot, SKU, area, initial/released/fulfilled/current reserved units and status; link to existing Admin order details.
- [x] Add an explicit empty state and keep the wide table inside a horizontal-scroll container on mobile.
- [x] Do not display customer PII or add a mutation control.

### Task 4: Verify and commit

- [x] Run RPC pgTAP, inventory unit tests, lint, typecheck, build and the focused Admin browser test. The full DB/RBAC suite passed both P4.4 RPC pgTAP gates; Verify passed lint, TypeScript, unit tests and build; authenticated Admin E2E passed the inventory/mobile workspace checks.
- [x] Verify all CI on implementation head `6b48e85`: [Auth PR checks](https://github.com/saifabedin66/Dairybuy1/actions/runs/47467465179) and [Storefront performance regression](https://github.com/saifabedin66/Dairybuy1/actions/runs/47467465190) both passed. The implementation and mobile-width corrections are committed on `feat/admin-p0-p8` (`10da284` through `6b48e85`).

The initial mobile E2E run found horizontal overflow from long native inventory select options. The first min-width correction reduced but did not remove it; constraining the selects to their available width fixed the browser check on `6b48e85`.

### Final review

- Read-only review of `a5e2a93..715ff8b`: no Critical or Important findings.
- Deferred minor: at more than 10,050 matching reservations, the capped page number can make the Next link repeat the final supported page. This affects only unusually large result sets; disable Next at the cap in a follow-up.
- Deferred minor: behavior fixtures do not directly cover duplicate release movements or an active order with a zero/negative net reservation. The aggregation and positive-balance filter cover these paths; add explicit fixtures in a follow-up.
- The reviewer scoped out pre-P4.4 branch work; review assessment was ready to merge with minor follow-up.
