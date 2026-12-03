# Dairybuy Admin P3 — Orders & Delivery Operations

**Status:** P3.0 and P3.1 complete; P3.2 implementation in progress  
**Repository:** `aryankhanstudent19-a11y/Dairybuy1`  
**Branch:** `feat/admin-p0-p8` (reuse only; no new branch)  
**PR:** #36 (keep open and draft; do not merge)  
**Production:** No deployment, DNS, Hostinger or hosted Supabase writes

## 1. Goal

Deliver a safe, auditable operational workspace for one-time orders and delivery dispatch while preserving the centrally managed Dairybuy model, customer order snapshots, existing subscription-delivery operations, and the primary-Admin-only security boundary.

## 2. Current implementation observed on the P2-green head

- `/admin/orders` provides a paginated one-time COD queue with date, slot, area and status filters.
- `/admin/orders/[id]` shows customer/address snapshot, line-item and monetary snapshots, delivery/payment information and status history.
- One-time COD status changes call the guarded `transition_one_time_cod_order` RPC.
- Existing database regressions cover order transitions, customer isolation, delivery confirmation, inventory settlement and COD lifecycle.
- `/admin/subscription-deliveries` has a separate subscription delivery queue and guarded dispatch/complete/fail RPC actions.
- Delivery completion remains separate from COD cash collection and payment verification.

## 3. Scope and sequence

### P3.0 — Baseline and contract audit
**Status: complete (read-only source audit).**
- Existing `delivery_assignments`, `delivery_assignment_orders`, COD collection and subscription delivery structures inspected.
- Existing COD assignment RPC audited; it accepts an Admin-supplied assignment ID and records the assignment's staff ID.
- Existing subscription dispatch requires an assignment before start; its assignment RPC accepts a staff UUID.

### P3.1 — One-time order queue and detail hardening
**Status: implemented; final-head CI verified green.**
- Queue and detail pages use the shared server-only primary-Admin guard.
- Queue E2E covers filters and pagination navigation.

### P3.2 — One-time dispatch and assignment
**Status: implementation in progress.**
- Reuse existing assignment tables and COD assignment/audit RPC.
- Add a Primary-Admin-only convenience RPC that creates/reuses one dispatch run per delivery date, slot and service area, and links each eligible one-time COD order.
- Require the normalized assignment link before one-time COD transitions to `out_for_delivery` or `delivered`.
- Keep delivery run status synchronized with dispatch and completion.
- Update the Admin server action to assign the order to the authenticated Primary Admin before dispatch.
- Subscription dispatch will explicitly assign the authenticated Primary Admin before invoking the existing start RPC; no staff account or new delivery ledger is introduced.
- Verify idempotency, concurrency serialization, audit actor, and COD/payment separation with disposable local database tests.

**Exit:** one authenticated Primary Admin is recorded as operator for all delivery types; no separate staff login or sub-role; every state change is guarded and auditable.

### P3.3 — COD collection and handover separation
- Review existing COD collection, handover and reconciliation records and UI.
- Preserve separate expected, collected, handed-over and reconciled states only where supported by existing schema.
- Keep amount validation, actor/time, idempotency and audit evidence.
- Never fabricate online payment success.

### P3.4 — Cancellation, customer isolation and audit regression
- Verify Kolkata-local 7 AM morning / 4 PM evening cancellation cutoffs against canonical server/database clock and slot rules.
- Test ownership, cutoff boundaries, race conditions against dispatch and inventory release.
- Preserve immutable order price/address snapshots and COD behavior.

### P3.5 — Admin E2E, mobile and exit gate
- Exercise the primary Admin one-time and subscription delivery lifecycle in disposable local Supabase.
- Exercise invalid transitions, duplicate submissions, COD separation and customer denial.
- Run lint, TypeScript, unit tests, pgTAP/RLS, Auth/Admin E2E, storefront performance and production build on the final P3 head.
- Keep PR #36 open/draft; no merge or deployment.

## 4. Invariants

- Exactly one Primary Admin login operates deliveries; no separate staff login or staff sub-role.
- The Primary Admin is the recorded assignee/operator for one-time and subscription deliveries.
- Reuse existing dispatch, assignment, COD and subscription state machines.
- Use the shared server-only Admin guard and database authorization; never trust client-supplied actor IDs.
- No service-role shortcut in application mutations.
- Use transactional RPCs for multi-row state changes; lock rows and make retries idempotent.
- Delivery status, COD collection, cash handover and payment settlement remain separate.
- Preserve customer RLS isolation and immutable order snapshots.
- No hosted Dev/Production database writes, deployment, DNS or Hostinger changes.
- Reuse `feat/admin-p0-p8`; no new branch and no intermediate merge.
