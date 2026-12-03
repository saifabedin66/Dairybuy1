# Dairybuy Admin P3 — Orders & Delivery Operations

**Status:** Plan drafted; implementation begins after baseline audit  
**Repository:** `aryankhanstudent19-a11y/Dairybuy1`  
**Branch:** `feat/admin-p0-p8` (reuse only; no new branch)  
**PR:** #36 (keep open and draft; do not merge)  
**Production:** No deployment, DNS, Hostinger or hosted Supabase writes

## 1. Goal

Deliver a safe, auditable operational workspace for one-time orders and delivery dispatch while preserving the centrally managed Dairybuy model, customer order snapshots, existing subscription-delivery operations, and the primary-Admin-only security boundary.

## 2. Current implementation observed on the P2-green head

- `/admin/orders` already provides a paginated one-time COD queue with date, slot, area and status filters.
- `/admin/orders/[id]` already shows customer/address snapshot, line-item and monetary snapshots, delivery/payment information and status history.
- One-time COD status changes already call the guarded `transition_one_time_cod_order` RPC; the UI action derives the next status and the RPC enforces transitions/idempotency.
- Existing database regressions cover order transitions, customer isolation, delivery confirmation, inventory settlement and COD lifecycle.
- `/admin/subscription-deliveries` already has a separate subscription delivery queue and dispatch/complete/fail RPC actions. It is not a substitute for one-time dispatch.
- The order detail UI explicitly distinguishes delivery completion from COD collection. P3 must preserve that separation.
- The order list/detail pages still contain direct role-query checks; review them against the shared server-only `getAdminContext` guard and P0 single-Admin boundary before extending functionality.

## 3. Scope and sequence

### P3.0 — Baseline and contract audit
**Status: completed (read-only source audit).**
1. Inspect order, order-item, status-history, COD collection/handover, delivery-assignment and dispatch schema/RPCs.
2. Map current status enums and legal transitions, cancellation cutoff implementation, idempotency keys/locking, audit writes and customer RLS.
3. Identify which UI/API paths are already implemented and avoid duplicate tables or parallel state machines.
4. Record migration dependencies and confirm all proposed DB tests run only on disposable local Supabase.

**Exit:** written schema/RPC/UI gap matrix; no production or hosted database access.

### P3.1 — One-time order queue and detail hardening
**Status: implemented; final CI verification pending.**
1. Reuse shared primary-Admin server guard on queue, detail and every mutation. **Implemented:** both queue and detail pages now call `requireAdmin()` rather than duplicating a weaker role lookup; the shared guard verifies the approved primary email and role.
2. Verify pagination/filter correctness, Kolkata-local delivery date display, snapshot fidelity and failure states.
3. Show customer, items, delivery slot/area, payment status and chronological status/audit history without exposing mutable customer data.
4. Add Admin E2E coverage for queue filters and order detail access. **Implemented:** primary-Admin E2E now opens the order queue and asserts delivery date, slot, area, status filters and pagination navigation. Detail deep-link/denial assertions remain for follow-up.

**Exit:** only the verified primary Admin can view/manage the operational queue; customer and anonymous access denied.

### P3.2 — One-time dispatch and assignment
1. Define the minimum operational dispatch contract from existing schema: assignment, assigned/ready/out-for-delivery states, assigned-at/by, handover and completion evidence.
2. Prefer extending existing safe RPCs/tables; do not create a second dispatch ledger if one already exists.
3. Add atomic, idempotent Admin RPC(s) with row locking, valid-transition checks, primary-Admin authorization and redacted audit history.
4. Add dispatch queue filters by Kolkata delivery date, slot, service area and dispatch state.
5. Add assign/unassign/reassign only if supported by the approved operating model; do not invent delivery staff accounts or sub-roles.

**Exit:** concurrent dispatch actions cannot double-assign or skip states; every change is auditable and customer-isolated.

### P3.3 — COD collection and handover separation
1. Inspect the existing COD lifecycle and payment status model first.
2. Keep order delivery status independent from COD collection status.
3. Represent expected, collected, handed-over and reconciled states distinctly only where the existing approved schema supports them; otherwise propose a migration contract before implementation.
4. Require amount validation against immutable order total, actor/time, idempotency and audit evidence.
5. Never allow manual marking of online payment as successful or fabricated provider confirmation.

**Exit:** delivery completion does not imply cash collection; duplicate or mismatched collection/handover attempts fail safely.

### P3.4 — Cancellation, customer isolation and audit regression
1. Verify Kolkata-local 7 AM morning / 4 PM evening cancellation cutoffs against the canonical server/database clock and slot rules.
2. Test customer cancellation ownership, cutoff boundaries, race conditions against dispatch and inventory release.
3. Test every invalid/duplicate transition and audit actor/snapshot.
4. Preserve order price/address snapshots and existing COD behavior.

**Exit:** cutoff, idempotency, audit history, inventory effects and RLS/customer isolation tests pass.

### P3.5 — Admin E2E, mobile and exit gate
1. Exercise the primary Admin one-time order lifecycle in disposable local Supabase.
2. Exercise invalid transitions, duplicate submissions, COD separation and customer denial.
3. Run lint, TypeScript, unit tests, pgTAP/RLS, Auth/Admin E2E, storefront performance and production build on the final P3 head.
4. Review migration diff and operational UI for regressions.

**Exit:** all relevant final-head CI green; report changed files, migrations, test evidence and remaining risks. Keep PR #36 open/draft and do not deploy.

## 4. Invariants

- One primary Admin login only; no staff sub-roles or vendor login.
- Use the shared server-only Admin guard and database authorization; never trust client-supplied status or actor IDs.
- No service-role shortcut in application mutations.
- Use transactional RPCs for multi-row state changes; lock rows and make retries idempotent.
- Do not merge delivery status and payment/COD status into one field.
- Do not change immutable order amount/address/item snapshots.
- Keep customer RLS isolation and anonymous denial.
- No production/hosted Dev database writes, deployment, DNS or Hostinger changes.
- Reuse `feat/admin-p0-p8`; no new branch and no intermediate merge.

## 5. Risks / decisions to resolve during P3.0

- Whether a one-time dispatch-assignment table or RPC already exists and is still authoritative.
- Existing COD expected/collected/handover/reconciliation schema and which states are actually persisted.
- Whether the canonical 7 AM / 4 PM cancellation cutoffs are enforced in database RPCs for one-time orders, not merely displayed in UI.
- Whether Admin queue/detail reads use the shared primary-Admin guard consistently.
- Whether current status history captures dispatch and COD events with sufficient actor and timestamp detail.

No new state machine or migration should be created until these points are verified.
