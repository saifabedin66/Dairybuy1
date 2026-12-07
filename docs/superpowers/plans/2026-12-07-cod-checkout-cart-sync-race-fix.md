# COD Checkout Cart-Sync Race Fix Implementation Plan

> **For agentic workers:** Use the native execution approach in this ChatGPT session; implement task-by-task with TDD.

**Goal:** Ensure an authenticated customer's cart is durably empty after a successful COD order, without an older debounced cart PUT restoring stale items.

**Architecture:** Keep the existing BagContext persistence and `flushCart()` API. Serialize debounced and explicit cart writes so a flush waits for older in-flight writes and persists the latest snapshot. Checkout must flush the current cart before order creation, then clear and flush the empty cart after confirmed order success; if the empty-cart flush fails, do not silently navigate as if persistence succeeded.

**Tech Stack:** Next.js 16, React 19, TypeScript, Vitest, Playwright.

## Global Constraints

- Do not change server cart/order APIs or database schema.
- Preserve guest-cart behavior and existing account/session ownership markers.
- Never allow an old snapshot write to complete after a newer explicit flush.
- Do not navigate to order confirmation until the empty cart persistence is confirmed.

## Review Focus

- A debounce timer exists when checkout starts: it must not race the explicit flush.
- A PUT is already in flight when flush starts: flush must serialize behind it.
- Cart changes during a flush: revision/dirty markers must remain correct.
- Cart PUT fails or returns 401: checkout must not claim successful empty-cart persistence.
- Order submission fails: customer's cart must remain available for retry.

---

### Task 1: Serialize cart persistence in BagContext

**Files:**
- Modify: `src/components/bag/BagContext.tsx`
- Test: add/update the repository's existing BagContext unit test location (identify the established test pattern before editing)

**Interfaces:**
- Preserve `flushCart(): Promise<boolean>`.
- Debounced persistence and explicit flush must use one serialized write path.

- [ ] Add a regression test proving an older in-flight PUT cannot finish after an explicit flush and overwrite its newer empty snapshot.
- [ ] Run the focused test and confirm it fails for the ordering bug.
- [ ] Track the scheduled debounce and active write; cancel the pending timer on explicit flush and await the prior write before sending the latest snapshot.
- [ ] Keep session markers and mutation-revision accounting tied to the snapshot actually persisted.
- [ ] Run focused tests, then the full Vitest suite.

### Task 2: Make COD checkout await cart persistence

**Files:**
- Modify: `src/components/checkout/CheckoutClient.tsx`
- Test: `e2e/cod-customer-journey.spec.ts` (existing failing journey)

**Interfaces:**
- Consume the existing `clearBag()` and `flushCart()` methods from `useBag()`.

- [ ] Add/strengthen the regression assertion that the authenticated `/api/cart` response is empty immediately after successful COD checkout.
- [ ] Ensure the current cart flush succeeds before posting the order.
- [ ] After verified order success, clear the local cart and await the empty-cart flush before navigating.
- [ ] Preserve the cart and show a recoverable error if pre-order persistence fails; do not create an order in that case.
- [ ] Run lint, typecheck, unit tests, and the Auth E2E workflow; inspect every failed check before any further change.

### Task 3: Review and report

- [ ] Review the final diff for unrelated changes and race-condition gaps.
- [ ] Confirm PR #7 required checks are green; do not merge PR #7 or deploy production as part of this fix.
