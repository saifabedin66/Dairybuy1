# Dairybuy Admin P3 — Orders & Delivery Operations

**Status:** P3.0–P3.5 implemented; final-head Auth, database/RBAC, verification and storefront performance CI green on `c49c5135fabd332bb5c4b3cac3deca7cc12439e2` (2026-12-04). Production release remains separately blocked by migration-ledger reconciliation and the unapproved Canteen 250 ml offer migration.  
**Repository:** `editorsasaQs/Dairybuy1`  
**Branch:** `feat/admin-p0-p8` (reuse only; no new branch)  
**PR:** #1 (keep open and draft; do not merge)  
**Production:** No deployment, DNS, Hostinger or hosted Supabase writes

## 1. Goal

Deliver a safe, auditable operational workspace for one-time orders and delivery dispatch while preserving the centrally managed Dairybuy model, customer order snapshots, existing subscription-delivery operations, and the primary-Admin-only security boundary.

## 2. Current implementation observed on the final P3 green head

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
- Keep PR #1 open/draft; no merge or deployment.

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

Historical gaps identified before P3.3 implementation (resolved):
- At the pre-implementation audit, P3.3 pgTAP coverage was missing; fixture-backed COD cash/handover regression coverage was subsequently added and is wired into CI.
- At the pre-implementation audit, the customer COD E2E stopped before cash collection/handover; the completed journey now records and verifies cash, accepts handover and checks the financial report.
- The initial report RPC had no bounded page contract; the implemented paginated RPC now caps page size and date range while preserving the original RPC.
- The initial page accepted malformed dates/UUID filters; strict calendar-date and UUID validation with safe notices was added.
- The initial handover idempotency key did not fingerprint the payload; the completed implementation serializes submissions, replays identical requests and rejects changed payloads.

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

### P3.4 — Cancellation, customer isolation and audit regression
**Status: implemented; final-head CI verified green.**
- Extracted the inclusive 07:00 morning / 16:00 evening Kolkata cutoff into a private immutable predicate used by the live cancellation RPC; the public API still always uses the database clock.
- Added deterministic pgTAP tests immediately before, exactly at and immediately after both cutoffs, null fail-closed cases, privileges, order-row locking, allowed-state boundary, inventory release/history and no payment/refund mutation.
- Added a disposable-local race between customer cancellation and atomic Primary Admin dispatch. Exactly one path must win; the losing path must leave no stale assignment, duplicate history or double inventory release.
- Extended the COD browser journey to assert the 7 AM cancellation-only deadline display and unchanged address, price and item snapshots after cancellation.
- Existing duplicate cancellation concurrency and foreign-customer denial remain in the final gate.

**Exit:** cutoff boundaries, ownership, dispatch race, one-time inventory release and immutable snapshots pass on disposable local Supabase.

### P3.5 — Admin E2E, mobile and exit gate
**Status: implementation added; final-head CI pending.**
- COD customer-to-Primary-Admin collection, verification, handover acceptance and report journey runs after the workflow provisions its one canonical Primary Admin fixture.
- Added a 390px mobile Admin smoke journey for one-time orders, COD reconciliation and subscription delivery workspaces; checks horizontal overflow and visible controls remain within the viewport.
- Expanded subscription delivery action unit tests for atomic dispatch, completion, failure, malformed IDs, stale states, authorization and safe error mapping.
- Existing P3.2 one-time dispatch integration/concurrency, P3.3 cash/report pgTAP, P3.4 cutoff/cancel-dispatch race, customer isolation/RLS, production build and storefront performance remain in the final CI gate.

**Exit:** all P3 workflows pass on one final branch head, with no merge, deployment or hosted database writes.

### Execution order and gates
- P3.2 atomic RPC + DB/action tests first; wait for all relevant CI checks to pass before P3.3.
- P3.3 Admin COD workspace and financial regression next; wait for relevant CI checks to pass before P3.4.
- P3.4 cutoff/race/snapshot tests next; debug and rerun until green before P3.5.
- P3.5 end-to-end/mobile/security/performance final gate. Any failed check blocks Phase 4.
- Every implementation commit stays on `feat/admin-p0-p8`; PR #1 remains open/draft. No merge, production deployment, hosted DB write or CI-threshold relaxation.


## 6. Final CI gate — verified green (2026-12-04)

**Status: P3 implementation and final CI exit gate are green on exact reviewed PR head `22431a33a4c23cbd4b942b462d68278aa79bad95`.** Auth, database/RBAC, verification and performance jobs all completed successfully on this same SHA. This does not authorize a merge, hosted migration or deployment.

Latest exact-head workflow evidence on `22431a33a4c23cbd4b942b462d68278aa79bad95`:

- Auth PR checks [#47301279290](https://github.com/editorsasaQs/Dairybuy1/actions/runs/47301279290): success.
  - Verify: 14/14 steps successful, including retry-helper contract, workflow YAML, lint, TypeScript, unit tests and production build.
  - Database/RBAC: 47/47 steps successful, including all five T5 database regressions, P3.2 atomic dispatch, P3.3 COD cash/handover, P3.4 cutoff/race, RLS isolation and concurrency suites.
  - Auth E2E: success. Customer authentication/checkout, mobile navigation, COD cash collection and Primary Admin handover, Primary Admin mobile workspace, catalogue/vendor/pricing, persisted COD lifecycle assertions and subscription checkout all passed. Failure-only diagnostic steps were skipped as expected.
- Storefront performance [#47301279496](https://github.com/editorsasaQs/Dairybuy1/actions/runs/47301279496): success.
  - Five routes benchmarked with 100 concurrent connections for 15 seconds each.
  - p97.5 latency: homepage 176 ms; products 792 ms; milk 80 ms; catalogue API 102 ms; milk-vendors API 86 ms.
  - Zero errors, timeouts or non-2xx responses; all routes remained within the 2,500 ms p97.5 budget and 10 requests/second minimum.
- All checks above belong to the same reviewed head SHA. No test thresholds were relaxed.

### Release boundary and remaining work

- Keep all work on `feat/admin-p0-p8`; keep PR #1 open/draft.
- The approved identity model is one Primary/Super Admin login; Recovery Admin is a recovery contact only, not a second login.
- P4 is now explicitly authorized for implementation (2026-12-04); P5–P8 remain roadmap-only and require separate approval.
- No merge, production deployment, hosted Supabase writes, migration-history repair or production configuration changes were performed.
- Dev still has four canonical main migration versions missing: `20261128090000`, `20261130210000`, `20261201114811`, and `20261202120000`. Its ledger version `20261127145811` functionally matches main `20261127165343` except for table COMMENT wording. Production has three renamed aliases: `20261130173400` matches `20261128090000`, `20261130173405` matches `20261130210000`, and version `20261201114811` has a stored-name mismatch but matching SQL body. The only actual Production migration absent from main parity after alias canonicalization is `20261202120000_extend_first_order_250ml_offer_to_canteen.sql`, which expands the free first-order offer to Canteen Milk outside the currently approved Cow/Buffalo-only scope. Existing Production migration workflows also contain stale source-file/ledger-count preflight assumptions (68/69 files and 67/68 records); they fail closed and must not be dispatched or bypassed until a reviewed reconciliation plan updates them.
- Reconcile Dev and Production independently using an owner-approved migration map; decide how the unapproved Canteen offer migration is retired or explicitly approved; update and review fail-closed preflight checks; only then consider any hosted migration-history repair or schema apply. These operations require separate explicit approval.
- Merge, deployment, production migration, ledger repair and production configuration changes remain unapproved and were not performed.


## 7. P3 phase closure

**P3 is closed as an implementation phase.** The exact reviewed PR head `22431a33a4c23cbd4b942b462d68278aa79bad95` has successful Auth PR checks [#47302268001](https://github.com/editorsasaQs/Dairybuy1/actions/runs/47305061350) and Storefront performance [#47302267987](https://github.com/editorsasaQs/Dairybuy1/actions/runs/47305061331). Auth Verify, Database/RBAC, Auth E2E and Performance load-smoke all completed successfully. The P3 phase closure does **not** close or merge PR #1 and does not authorize production migration or deployment.
