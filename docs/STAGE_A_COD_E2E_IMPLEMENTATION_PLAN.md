# Stage A — Customer-Facing One-Time COD E-commerce Completion

**Repository:** `saif2345955/DairyBuy`  
**Base:** `main` at `d3477302562a1234bc6a9d5c3eab65fb4215f8fa`  
**Working branch:** `feature/stage-a-cod-customer-e2e`  
**Scope:** Customer-facing one-time Cash on Delivery (COD) purchase lifecycle only.

## Objective

Prove and complete the real customer journey in a disposable local Supabase environment: browse products, choose a product/variant/quantity, add and edit the bag, authenticate, save a serviceable address, choose a delivery date and slot, review authoritative pricing, place exactly one COD order, see it in My Orders, inspect order details, cancel within the configured deadline, and confirm delivery after the fulfillment lifecycle marks it out for delivery.

A visible component or mocked RPC test is not sufficient evidence of a working purchase. The browser E2E suite must create and inspect real records in the disposable database. No production customer orders, production migrations, or production database writes are in scope.

## Baseline findings

- PR #6 is merged into `main`; main is at merge commit `d3477302562a1234bc6a9d5c3eab65fb4215f8fa`.
- The repository has a Playwright Chromium setup and a local Supabase + Mailpit CI job.
- Existing browser E2E covers signup/email confirmation, login/logout/session refresh, address ownership, slot lookup, live checkout price validation, and a COD-only checkout screen.
- Existing checkout browser E2E intentionally does **not** submit an order; the workflow asserts that no commerce records were created.
- Existing API and pgTAP tests cover COD order RPC, idempotency, cancellation RPC, inventory lock order, address snapshots, status transitions, and customer delivery confirmation.
- The missing proof is the joined customer-facing purchase lifecycle: UI-driven product selection through actual COD order creation and subsequent My Orders/detail/cancellation/delivery confirmation.
- The order-creation RPC previously did not write the initial `pending_confirmation` event to `order_status_history`; cancellation/fulfillment events existed, leaving the customer timeline incomplete. Stage A adds an insert trigger plus a safe backfill for existing one-time COD orders.
- The order history and detail pages currently show cancellation controls based on status/payment state but do not use the already-existing Kolkata-aware cancellation deadline helper. The RPC remains authoritative, but the UI can offer a doomed cancellation attempt after cutoff.

## Implementation sequence

### A0 — Safety and baseline
- Work only on this feature branch.
- Confirm local-only Supabase CI remains isolated; no hosted project ref, production key, remote DB, or production migration action.
- Record current workflow and test commands; retain artifacts on E2E failure.

**Exit gate:** branch starts at verified main; CI uses disposable local Supabase only.

### A1 — Customer product selection and bag E2E
- Drive the real catalogue/product detail or milk selector UI.
- Verify category/product navigation, available variant selection, quantity changes, add-to-bag, bag contents, quantity increment/decrement, remove, and cart persistence.
- Cover both a fixed-price grocery dairy SKU and a milk selection with vendor + 500 ml–10 L quantity where test data permits.
- Verify stale/unavailable variants cannot be submitted.

**Exit gate:** browser test proves the selected product/variant/quantity reaches the authenticated persisted cart with expected identity and quantity.

### A2 — Authentication and address journey
- Exercise signup + email confirmation and login/logout in the same customer journey.
- Use the customer-facing address book to add a Topsia serviceable address, set/default it, edit it, and select it at checkout.
- Verify unsupported pincode, anonymous checkout, foreign customer address, and logout cart isolation.

**Exit gate:** checkout can only use the authenticated customer's saved serviceable address.

### A3 — Checkout review and pricing
- Verify selected address, Kolkata timezone, delivery date, configured delivery slots (8–11 AM and 4–7 PM), cutoff rules, and final line-level delivery pricing.
- Verify totals are server-derived and cannot be overridden by browser payload.
- Verify COD is the only offered payment option in this scope.
- Verify preview does not create order/payment/inventory/COD collection records and does not mutate the cart.
- Verify disabled/loading/error states and safe retry behaviour.

**Exit gate:** UI review summary matches server calculation and invalid selections fail closed.

### A4 — Real successful COD order placement
- Submit from the customer checkout UI against disposable local Supabase.
- Assert exactly one order and its order_items are created; status is `pending_confirmation`, payment method `cod`, payment status `pending`.
- Assert item/product/variant/vendor/price snapshots, address snapshot, delivery slot/date, totals, and inventory reservation are correct.
- Assert cart is cleared only after verified order confirmation.
- Retry the same idempotency key / simulate duplicate submission and assert the same order is returned without duplicate order/items/reservations.

**Exit gate:** one real browser purchase produces exactly one internally consistent COD order.

### A5 — My Orders and order detail
- Verify the newly placed order appears newest-first in My Orders with correct order number, items, quantity, delivery date/slot, COD state, and total.
- Open detail/confirmation and verify line items, price breakdown, immutable address snapshot, and status timeline.
- Verify a second customer cannot view the order and anonymous users are redirected to login.
- Verify empty order history and list refresh after mutations.

**Exit gate:** customer can reliably find and inspect only their own order.

### A6 — Customer cancellation
- Use the existing `isDeliveryCancellationAllowed` Kolkata clock helper in both history and detail UI.
- Show cancellation only for eligible COD pending orders and only through the configured inclusive deadline; hide for past dates, delivered/out-for-delivery/cancelled orders, and after cutoff.
- E2E cancel an eligible real order; assert cancelled status/history, reservation release/restock, cart remains unaffected, and repeat cancellation is idempotent.
- Verify a post-deadline request is rejected by the RPC even if manually invoked.

**Exit gate:** UI affordance and database enforcement agree; cancellation releases inventory exactly once.

### A7 — Fulfillment and customer delivery confirmation
- Verify staff/admin status progression to `out_for_delivery` using the existing authorized transition path in local test setup.
- Verify the customer sees the delivery confirmation action only for their own eligible out-for-delivery order.
- Confirm delivery from the customer UI; assert delivered status/history and inventory reservation settlement.
- Verify repeat confirmation is safe and COD cash collection remains a separate accounting event.

**Exit gate:** customer delivery confirmation completes the order lifecycle without falsely marking COD as collected.

### A8 — Regression and release gate
- Extend GitHub Actions Playwright job to run the full customer journey and preserve trace/video/screenshot artifacts on failure.
- Keep database RBAC, pgTAP, inventory/order/cancellation concurrency tests.
- Run ESLint, TypeScript, unit tests, production build, Playwright E2E, and local database postconditions.
- Inspect all checks on the PR head and verify Vercel Preview separately; do not merge unless all required checks are green.

**Exit gate:** all Stage A checks green on the exact PR head commit.

## Explicit exclusions

- UPI/card gateway, online payment webhooks, refunds/refund approval, subscriptions, and production data migration are outside Stage A.
- No live production order should be created as part of testing.
- A passing local E2E run is not by itself production launch approval; production migration/deployment requires a separate release decision.

## Acceptance criteria

1. A new customer can complete the full UI-driven COD purchase journey without test-only cart seeding.
2. Exactly one order is created for one checkout intent, even on duplicate submission/retry.
3. The order appears in My Orders and its detail view is ownership-protected.
4. Customer cancellation works only when eligible and releases inventory exactly once.
5. Customer delivery confirmation works after authorized fulfillment progression and does not imply cash collection.
6. All tests run against disposable local Supabase; no production Supabase mutation occurs.
7. All lint, typecheck, unit, database/RBAC/concurrency, build, Playwright, and preview checks pass on the PR head.
