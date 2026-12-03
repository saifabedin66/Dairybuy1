# Dairybuy Admin P3 — Orders & Delivery Operations

**Status:** P3.0–P3.2 complete; P3.3 implementation in progress; P3.4 implementation in progress; P3.5 mobile/action coverage added; final P3 CI gate pending  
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
**Status: implemented; final-head CI verified green on the preceding P3.2 checkpoint.**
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

## 5. Advanced implementation plan — audit findings (2026-12-03)

### Confirmed current state
- P3.0 baseline audit and P3.1 queue/detail are implemented; retain their existing authorization and pagination behavior.
- P3.2 one-time dispatch currently invokes assignment and order transition as two separate RPC transactions. A cancellation/status race between them can leave a stale assignment link even though dispatch failed.
- P3.2 subscription dispatch likewise assigns and starts through separate RPC transactions.
- The P3.2 pgTAP file currently checks function/trigger/grant definitions; it does not exercise a complete fixture-backed dispatch, retry, rollback or concurrent same-order request.
- The existing COD collection, collection review, discrepancy adjustment, cash handover, handover review/correction and financial report database RPCs already exist. Their backing tables intentionally have RLS enabled and no direct API grants/policies. The Admin COD/cash-handover workspace and navigation are already present; P3.3 is hardening and test coverage, not a duplicate UI rebuild.
- Existing COD collection logic records money independently from order delivery; payment is captured only by successful Admin verification. Handover acceptance is a separate cash-to-office event and must not capture a payment.
- Customer cancellation is enforced in the database using Asia/Kolkata time and slot-specific 07:00 / 16:00 deadlines. Current cancellation pgTAP coverage is largely privilege/contract-oriented; the existing browser journey exercises a future-date cancellation, not exact cutoff boundaries or dispatch/cancel races.
- Existing browser coverage exercises a customer-created one-time COD order, Admin status progression, customer delivery confirmation and pending COD state. It does not fully assert Primary Admin dispatch assignment, subscription dispatch assignment, cash collection/handover, or the failure/race paths required for the P3 exit gate.

### P3.2 — Atomic dispatch and assignment hardening
1. Add one guarded transactional dispatch RPC for one-time COD that performs Primary Admin assignment and `out_for_delivery` transition in the same transaction. If the transition fails, assignment/link/audit changes must roll back.
2. Add an equivalent guarded transactional subscription dispatch RPC that assigns the authenticated Primary Admin and starts the delivery atomically; preserve existing subscription status and reservation state machines.
3. Change both Admin server actions to call only the atomic dispatch RPC; keep complete/fail actions on their existing guarded RPCs.
4. Expand pgTAP to fixture-backed cases: non-Admin denial, wrong order type/payment/status, no-assignment dispatch rejection, successful Primary Admin assignment, same-order replay, same-run grouping across orders, cross-date/slot/area isolation, assignment actor, dispatch-run state, customer delivery confirmation, and rollback when transition is invalid.
5. Add a database concurrency regression for two simultaneous dispatch requests on the same order and different orders in the same delivery group. Assert exactly one link per order, one active run for the group, no duplicate audit/link records and consistent status.
6. Add unit tests for the server actions: RPC selection, no follow-up transition call after atomic dispatch, authorization/error mapping, malformed IDs and stale state.

Exit evidence: database and action tests prove atomicity, idempotency, grouping, actor integrity and COD/payment separation.

**P3.2 completion evidence (2026-12-03):** atomic one-time and subscription dispatch wrappers; one-time dispatch pgTAP 23/23; assignment/security pgTAP 14/14; same-order and same-group concurrency script; action unit tests; latest-head Auth PR checks, database/RBAC, build/verify and storefront performance all green on `de1233c595bab05f6a7e512a39f0e495ac89850c`. No hosted database, merge or deployment was performed.

### P3.3 — COD collection, handover and financial workspace
**Audit status: complete (2026-12-03). Existing Admin COD workspace/actions are present; this slice is hardening and verification, not a duplicate rebuild.**

Confirmed current implementation:
- `/admin/cod` report and unhanded-collection workspace; `/admin/cod/[orderId]` collection detail.
- Server actions exist for collection record, verify/reject, discrepancy correction, handover submit, accept/dispute and recount correction.
- Navigation includes COD & cash; all actions use the shared Admin context and guarded RPCs.
- Existing RPCs and backing tables are additive, RLS-protected, with direct API table grants revoked.
- Existing action unit tests cover the six RPC paths and basic validation/error mapping.

Confirmed gaps to close:
- No P3.3 database pgTAP test files exist in the current tree, despite the expected migration/function contracts.
- The customer COD E2E exercises delivery but does not exercise cash collection, Admin verification, handover or financial reporting.
- The report RPC returns every matching row for up to 367 days; no page/limit contract exists.
- Date parsing accepts impossible calendar dates such as a day beyond a month's actual length; malformed area/operator filters can reach UUID RPC parameters and fail the page.
- Handover idempotency currently keys only by actor + idempotency key; a replay with the same key but a different collection set or received amount can return the earlier batch without detecting a changed request.

P3.3 implementation plan and gates:
1. Keep the existing RPC/table architecture and add a request fingerprint to handover idempotency so the same key with changed collection IDs or received amount is rejected; identical retries must replay.
2. Add a bounded paginated financial-report RPC (stable ordering, total count, page size cap, offset validation) and update the Admin UI with previous/next navigation. Preserve existing 4-argument report RPC for compatibility unless call-site audit proves safe to replace.
3. Strictly validate YYYY-MM-DD calendar dates and UUID area/operator filters at the page boundary; invalid filters should produce a safe validation notice and never leak raw SQL errors.
4. Expand action unit tests for no Admin context, paise overflow/decimal validation, malformed IDs, duplicate IDs, request mapping, safe error mapping and idempotent action behavior.
5. Add pgTAP contract/authorization tests for every public/private RPC, SECURITY DEFINER + empty search_path, authenticated-only grants, private function denial, RLS/direct-table denial, unique indexes, payment capture only on exact verification, rejected/disputed pending state, append-only correction evidence, handover exact-match acceptance, dispute/recount, same-key replay and report range/filter/pagination isolation.
6. Extend the disposable Auth/Admin E2E journey: after customer confirms delivery, Primary Admin records exact COD cash, verifies it, submits a handover, accepts the exact handover, and verifies the report. Assert payment remains pending before verification and handover never changes payment state.
7. Run P3.3-specific pgTAP, action unit tests, Auth/Admin E2E, full database/RBAC, lint, TypeScript, build and storefront performance. Debug and rerun every failure; do not weaken thresholds.

Exit evidence: bounded report paging; strict filter/date validation; identical-key replay and changed-payload rejection; all collection/handover RPC boundaries and financial separation covered; full Admin cash lifecycle passes in disposable local Supabase.

1. Reuse existing RPCs only: `record_cod_cash_collection`, `get_admin_cod_collection`, `review_cod_cash_collection`, `resolve_cod_collection_discrepancy`, `get_my_unhanded_cod_collections`, `submit_delivery_cash_handover`, `review_delivery_cash_handover`, `correct_delivery_cash_handover`, and `get_admin_cod_financial_report`. Do not grant direct table access or introduce a parallel ledger.
2. Add a Primary-Admin-only Admin COD workspace and navigation entry. Show delivered one-time COD orders, recorded collection state, amount variance, receipt/note, review status and handover status from guarded RPC/report results.
3. Add server actions for record, verify/reject, discrepancy correction, handover submission, accept/dispute and recount correction. Validate IDs, integer paise, reason/evidence lengths and idempotency keys on the server; map database errors without exposing SQL.
4. Show collected cash, disputed/rejected collections, pending verification, unhanded cash and handover batches separately. A handover is not a payment capture; only exact verified collection settles COD.
5. Add report filters by Kolkata business date range, service area and operator, with explicit paise-to-INR formatting. Preserve pagination/limits to avoid loading unbounded financial history.
6. Add pgTAP assertions for exact/short/over collection, duplicate replay, wrong actor/assignment, review verify/reject, discrepancy correction before/after handover, handover grouping/idempotency, exact/short handover review, correction evidence, report isolation and no accidental payment capture.
7. Keep operator identity as the single authenticated Primary Admin. Do not create staff accounts, role logins or fake delivery agents.

Exit evidence: every collection/handover transition is server- and DB-authorized, audited, idempotent and financially separated; the report reconciles to source RPC totals.


**P3.3 implementation added (2026-12-03):**
- Added `request_fingerprint` to cash handovers, backfilled existing batches, serialized same-actor/key submissions with an advisory transaction lock, replayed identical payloads and rejected changed payloads.
- Added bounded report pagination (50 rows in UI; DB maximum 100 rows; date window <=366 days; offset bounded), stable order, total count, and preserved the original 4-argument RPC.
- Added real calendar-date and UUID filter validation with safe notices.
- Expanded COD action tests and added P3.3 pgTAP contract checks (40 assertions) plus a customer-to-Primary-Admin COD collection, verification, handover and report browser journey.
- Reused the workflow-provisioned canonical Admin fixture; no second Admin identity is created by the COD E2E.

### P3.4 — Cancellation, ownership, dispatch race and immutable snapshots
**Audit status: complete.** Existing cancellation RPC already locks the order, checks owner, applies inclusive Kolkata slot deadlines and releases inventory in the same transaction. Existing concurrency test covered duplicate customer cancellation, but not cancellation-vs-dispatch; cutoff boundary behavior was not deterministically testable.

**Implementation added (2026-12-03):**
- Extracted the inclusive cutoff decision into private immutable `is_customer_cod_cancellation_open(date,time,timestamp)`; the live cancellation RPC uses the helper with `now() AT TIME ZONE 'Asia/Kolkata'`. No user-supplied clock is accepted by the public RPC.
- Added pgTAP coverage for just-before, exactly-at and just-after 07:00 and 16:00, fail-closed nulls, function privileges, order-row locking, pre-dispatch-only state, inventory release/history, and no payment/refund mutation.
- Added a disposable-local concurrency script racing customer cancellation against atomic Primary Admin dispatch; it asserts one winner and no stale assignment, duplicate history or double inventory release.
- Extended the COD browser journey to assert the customer-only cancellation flow displays the 7 AM deadline and that address, price and item snapshots remain identical after cancellation.

### P3.5 — Admin E2E, mobile and exit gate
**Implementation added (2026-12-03):**
- Added mobile Admin workspace smoke coverage at 390px for one-time orders, COD reconciliation and subscription deliveries; checks horizontal overflow and visible control bounds.
- Expanded subscription delivery server-action unit tests for atomic dispatch, completion, failure, stale state, malformed IDs, authorization and safe database error mapping.
- Moved the COD lifecycle E2E after canonical Primary Admin provisioning and mobile Admin checks after the same fixture; the workflow now runs the customer-to-COD-cash lifecycle using the existing single Admin identity.
- Existing P3.2 DB integration/concurrency, P3.3 cash/report, P3.4 cutoff/cancel-dispatch race and existing customer isolation/RLS suites remain in the final gate.

**P3.5 exit gate remains pending until latest-head CI passes:** YAML, lint, TypeScript, unit tests, disposable pgTAP/RLS, cancellation/dispatch and inventory concurrency, customer/Admin Playwright, mobile Admin smoke, production build and storefront performance. No merge, hosted DB write or production deployment.

### P3.4 — Cancellation, ownership, dispatch race and immutable snapshots
1. Add functional pgTAP fixtures for morning and evening deadlines with deterministic database clock handling; verify before, exactly at, and after 07:00 / 16:00 Kolkata time and on a non-delivery date.
2. Verify only the owning customer can cancel; Admin cannot use the customer cancellation RPC as a substitute for fulfillment controls; anonymous and another customer are denied.
3. Race customer cancellation against Admin dispatch using the order row lock. Exactly one valid terminal path must win; no stale assignment, duplicate history, negative reservation or double release may remain.
4. Assert cancellation is rejected after dispatch, delivery or payment settlement; cancellation before cutoff releases each reserved inventory row exactly once and leaves COD payment pending with no collection/refund record.
5. Assert order item price, vendor, product and address snapshots remain unchanged through status, delivery, cancellation and collection workflows.
6. Add customer-facing E2E coverage for exact cutoff display/behavior without exposing cutoff text outside the cancellation flow.

Exit evidence: cutoff boundary, owner isolation, race, inventory ledger and immutable snapshots pass against disposable local Supabase.

### P3.5 — Full Admin lifecycle, mobile and phase gate
1. Extend browser E2E for one-time order queue/detail/filter/pagination, dispatch assignment/run grouping, customer delivery confirmation, subscription dispatch/complete/fail, COD collection/review/handover and report.
2. Verify duplicate clicks/reloads, stale forms, invalid transitions, no payment capture on delivery/handover, and no unauthorized customer/admin route or RPC access.
3. Add mobile viewport checks for Admin navigation, order detail, dispatch actions, COD forms and report tables; verify no horizontal overflow or inaccessible controls.
4. Run full final-head checks: YAML, lint, TypeScript, unit tests, pgTAP/RLS, concurrency scripts, Playwright Auth/Admin/customer E2E, production build and storefront performance.
5. Inspect all P3 migration diffs and test artifacts; document that only disposable local Supabase was used. Do not run hosted migrations, merge or deploy.

### Execution order and gates
- P3.2 atomic RPC + DB/action tests first; wait for all relevant CI checks to pass before P3.3.
- P3.3 Admin COD workspace and financial regression next; wait for relevant CI checks to pass before P3.4.
- P3.4 cutoff/race/snapshot tests next; debug and rerun until green before P3.5.
- P3.5 end-to-end/mobile/security/performance final gate. Any failed check blocks Phase 4.
- Every implementation commit stays on `feat/admin-p0-p8`; PR #36 remains open/draft. No merge, production deployment, hosted DB write or CI-threshold relaxation.
