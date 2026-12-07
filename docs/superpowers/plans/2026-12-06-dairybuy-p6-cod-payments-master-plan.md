# Dairybuy P6 — COD Payments, Cash Handover & Reconciliation Master Plan

**Status:** Owner-authorized implementation plan (2026-12-06)  
**Repository:** `saifabedin66/Dairybuy1`  
**Working branch:** `feat/p5-closeout`  
**Scope:** COD only. Razorpay and every online payment gateway are explicitly excluded.

## Goal

Complete the Admin-side COD financial operations without conflating delivery fulfillment with cash collection. Preserve the existing customer COD checkout, order/payment records, Primary Admin authorization boundary, and existing database RPC pattern. Add only behavior proven necessary by inspection and regression tests.

## Non-negotiable constraints

- No Razorpay, online gateway, payment-intent provider, SDK, provider webhook/signature, gateway credentials, or gateway-specific state additions.
- COD cash collection must be an explicit, separately authorized operation. Marking an order delivered must never itself record cash collection.
- Server/database remains authoritative for order total, payment amount, actor, timestamps, and state transitions. Never trust a client-supplied amount or actor identity.
- Every financial mutation must be transactional, idempotent, auditable, and scoped to the exact order/payment. Reject stale, duplicate, over-collection, wrong-order, wrong-customer, invalid-state, and unauthorized requests.
- Preserve one Primary/Super Admin login. Do not introduce staff roles or a second privileged login.
- Do not weaken RLS, expose service-role credentials to browser code, or bypass existing server-side Admin guards.
- Cash refund execution is **not authorized by this plan**. First inspect existing refund policy and schema; record a refund only if an existing approved workflow already defines it. Otherwise leave execution disabled and return the policy question to the owner.
- No production deployment, hosted Supabase migration, production scheduler/configuration change, or merge to `main` without separate explicit approval.
- Work only on `feat/p5-closeout`; do not rewrite branch history or touch the former diverged branch.

## Existing contracts confirmed before planning

- Admin order queue and detail are under `src/app/admin/orders/`; both use the Primary Admin guard.
- One-time orders expose `payment_status`, `payment_method`, and `total_paise`; the Admin detail page currently labels payment as Cash on delivery and explicitly says delivery completion does not mark cash collected.
- Existing order status action calls `dispatch_one_time_cod_order_as_primary_admin` for dispatch and `transition_one_time_cod_order` for other fulfillment transitions.
- Generated Supabase types expose `create_cod_order`, `cancel_customer_cod_order`, and `transition_one_time_cod_order`.
- Existing subscription COD contract tests protect a separate COD checkout/generation path. P6 must not regress that path or conflate subscription plan payment with one-time order collection.
- The precise payment table schema, one-time COD collection functions, audit-event conventions, and current admin payment screens/actions must be inspected from the working branch before implementation. No schema or RPC shape is assumed by this plan.

## Task sequence and gates

### P6.0 — Baseline audit and executable contract
1. Inspect the current branch head and diff against `main`; preserve the two P5 documentation commits.
2. Inspect the complete one-time order/payment schema and migration history, including constraints, indexes, RLS, grants, triggers, and payment/order status relationships.
3. Inspect existing COD checkout, cancellation, dispatch, fulfillment, Admin authorization, audit logging, and any cash collection/handover/reconciliation implementation.
4. Map current payment states and allowed transitions from executable SQL and tests; identify legacy/ambiguous records.
5. Add a focused baseline database test that proves delivery completion does not collect COD and captures the current payment contract.
6. Produce a reviewed state-transition matrix and identify the smallest safe forward-only migration, if one is actually required.

**Gate:** No production code change until schema and current behavior are understood; baseline test passes and the state matrix matches existing database behavior.

### P6.1 — Database-authoritative COD collection
1. Define the permitted collector/actor as the existing Primary Admin only, unless current repository policy already provides a narrower authorized operation.
2. Implement or harden a single transactional database boundary for COD collection, reusing the existing payment record rather than creating a parallel ledger unless schema audit proves that necessary.
3. Derive amount from the persisted order/payment record; never accept an arbitrary amount from the browser.
4. Lock the relevant order/payment rows and enforce valid order/payment state, exact amount, currency, COD method, and no prior collection.
5. Add an idempotency key with deterministic replay response; conflicting replay must fail safely.
6. Record server actor and timestamp, and append the existing trusted audit event in the same transaction.
7. Preserve function security, empty search_path, explicit grants, RLS, and customer isolation.
8. Add pgTAP behavior tests: success, replay, conflicting replay, duplicate collection, over/under amount attempts, wrong method, cancelled/failed order, stale status, cross-order/customer access, anon/authenticated denial, and audit atomicity.

**Gate:** Focused pgTAP and disposable-database tests pass; no collection is possible by merely changing delivery status.

### P6.2 — Primary Admin collection interface
1. Inspect current order detail and queue UX before changing layout.
2. Show expected COD, collection state, collector, and collection time only from authoritative persisted records.
3. Add an explicit collection action only for eligible orders and only through the P6.1 server/database boundary.
4. Do not expose amount editing; display server-calculated amount and require an intentional confirmation.
5. Handle replay, stale page, invalid transition, unauthorized actor, and server errors without optimistic success.
6. Revalidate queue and detail views after confirmed server success.
7. Add Vitest/server-action tests and Primary Admin Playwright journey; verify customer and anonymous denial and mobile layout.

**Gate:** Browser journey proves only authorized Primary Admin can collect once; order delivery state and COD payment state remain independent.

### P6.3 — Cash handover and reconciliation
1. Inspect whether the business currently has a persisted cash-handover concept. Do not invent a cashbox, staff role, or handover schema without evidence.
2. If a supported existing handover workflow exists, harden it with transactionality, actor/time, amount totals, immutable references, idempotency, and audit.
3. If no supported handover workflow exists, implement a minimal Primary Admin-only closeout/reconciliation view using persisted COD collection records; do not fabricate a staff custody model.
4. Reconcile expected vs collected amounts and counts by delivery date/slot, with explicit treatment for pending, cancelled, failed, and refunded records.
5. Prevent duplicate inclusion, cross-period leakage, and silent edits to historical collection records.
6. Add database and service tests for totals, filters, pagination, concurrency/replay, and mismatched totals.

**Gate:** Reconciliation totals are derived from authoritative payment records and match independent SQL assertions.

### P6.4 — Refund/return policy boundary
1. Inspect existing refund policy, cancellation/refund migrations, and customer-facing policy text.
2. Separate refund *recording* from actual cash payout. A gateway refund must never be claimed or represented.
3. If existing policy and schema do not explicitly define cash refund approval, amount limits, actor, proof/reference, and state transitions, do not implement cash payout.
4. Add only safe read-only visibility or explicitly supported refund records; otherwise document the unresolved owner decision and leave the execution path unavailable.
5. Add tests proving a COD refund cannot exceed collected cash, cannot be duplicated, cannot mutate another order, and cannot claim online provider confirmation.

**Gate:** No cash refund execution without a separately approved, explicit owner policy. P6 may close with refund execution deferred and clearly documented.

### P6.5 — Security, regression and release evidence
1. Run focused pgTAP, adjacent P3 order/dispatch tests, P5 subscription COD tests, inventory regressions, and audit/RLS/grant checks.
2. Run focused Vitest, full unit suite, lint, typecheck, Playwright Admin/customer authorization journeys, and production build as applicable.
3. Inspect full diff and every forward-only migration for function security/search_path/grants, RLS, locking, idempotency, money invariants, audit atomicity, and data compatibility.
4. Search the P6 diff for prohibited gateway/provider additions; confirm none are present.
5. Run GitHub Actions on the exact final branch head and record all job IDs/statuses.
6. Commit each completed logical task to `feat/p5-closeout`; do not merge or deploy.
7. Present final changed-file list, migrations, test evidence, residual risks, and explicit deferred refund-policy decision.

**P6 exit criteria:** COD collection is secure, explicit, amount-correct, idempotent, auditable, and isolated; delivery completion remains separate; cash handover/reconciliation reflects only persisted collections; subscription COD regressions pass; no online gateway code exists; all applicable CI checks are green on the exact reviewed head.

## Implementation order

P6.0 → P6.1 → P6.2 → P6.3 → P6.4 → P6.5.  
Each task is a separate review/CI gate. If an audit reveals a missing business-policy decision or unsafe legacy data condition, stop that task and report the exact decision required rather than guessing.


## Execution progress — 2026-12-06

### P6.0 audit findings

- Confirmed the existing one-time COD ledger and RPCs are already present: collection recording, Primary Admin verification, discrepancy adjustment, cash handover, and paginated financial reporting.
- Confirmed the existing collection writer locks the order, requires delivered one-time COD, checks a pending COD payment against the order total, records audit data, and does not capture payment during collection.
- Confirmed P3.3 restores SECURITY DEFINER public wrappers and revokes direct authenticated access to private cash-ledger implementations; RLS and direct table grants remain restrictive.
- Confirmed the single-Admin migration makes `private.is_admin_or_owner()` true only for the verified Primary Admin identity.
- Gap found: the legacy collection writer also accepts a delivery-assignment staff actor. The approved single-Primary-Admin model requires the database collection entry point to reject that path.
- Gap found: the current Admin collection form submitted a client-entered amount. P6 now derives the amount from the locked `orders.total_paise` value.
- Existing subscription COD flows remain separate and are not changed by this slice.

### P6.1 / P6.2 implementation in progress

- Added migration `20261206100000_p6_1_primary_admin_authoritative_cod_collection.sql`.
- Added a new Primary Admin-only RPC with no amount parameter; it derives the authoritative order total and reuses the existing transactional ledger writer.
- Hardened the legacy RPC signature: it now checks Primary Admin authorization, rejects any amount that differs from the persisted order total, and delegates to the new guarded boundary.
- Updated the Admin collection action and detail form so no amount is accepted from the browser.
- Added pgTAP contract coverage and updated the existing P3.3 denial assertion to the Primary Admin-only policy.
- Updated the Admin server-action tests to verify the new RPC is called without an amount and ignores a forged form amount.

### Validation status and next gate

- Source and migration changes are committed on `feat/p5-closeout`; no hosted database has been modified.
- Draft PR #3 was opened for verification only: https://github.com/saifabedin66/Dairybuy1/pull/3
- The branch is 1 commit behind `main` and GitHub currently reports the draft PR merge state as `dirty`; no CI check runs were created for the latest head. Do not merge or rewrite branch history to bypass this.
- P6.1 is **implemented but not validated** until the branch-base conflict is resolved through an approved forward-only process and CI executes successfully.
- P6.2 is **partial**: the collection form/action changed, but mobile/browser journey and server-action tests still need CI verification.
- P6.3–P6.5 remain not started. No cash refund execution, production deployment, hosted Supabase migration, or merge has been performed.

### P6.3 implementation — Primary Admin closeout summary

- Confirmed the pre-existing handover tables/RPCs implement a delivery-operator-to-Admin custody flow: collections must belong to the authenticated delivery operator and be linked to that operator's delivery assignment.
- P6.1 now records collections under the single Primary Admin identity. That actor does not represent a delivery-assignment cash custodian, so the old unhanded-collection submission form is not a valid closeout path for the approved single-Admin model.
- Kept the existing handover review/recount history visible for legacy batches, but removed the unusable staff handover submission panel from the Primary Admin COD page. No staff role, second login, cashbox, or custody fiction was introduced.
- Added migration `20261206130000_p6_3_primary_admin_cod_closeout_summary.sql` with an authenticated Primary Admin-only, SECURITY DEFINER RPC. It groups delivered one-time COD orders by Kolkata delivery date, service area and slot and returns expected order totals, recorded cash, verified cash, unrecorded orders/value, disputed/rejected counts, unverified recorded cash, and absolute collection variance.
- The summary reads the persisted orders and `cod_collections` ledger only. It does not mutate payment state, invent a cash handover, or treat unverified cash as captured.
- Updated `/admin/cod` to use the new aggregate RPC rather than calculating global counts from only the current 50-row report page. Added a responsive horizontally scrollable date/area/slot closeout table and filtered totals.
- Added pgTAP contract test `p6_3_primary_admin_cod_closeout_contract.test.sql` plus fixture-backed `p6_3_primary_admin_cod_closeout_behaviour.test.sql`. The behavior fixture checks expected/recorded/verified/unverified totals, unrecorded count/value, variance, date filtering, and customer denial.
- Wired both P6.3 pgTAP tests into the disposable Supabase database CI workflow.
- Current P6.3 status: implementation committed on `feat/p5-closeout`; pending fresh CI and SQL behavior verification. No hosted database, production deployment, or merge has been performed.


### P6.4 audit — refund/return policy boundary (2026-12-06)

- Added detailed audit and gated implementation plan: `docs/superpowers/plans/2026-12-06-dairybuy-p6-4-refund-policy-audit-plan.md`.
- The customer refund/cancellation page currently defines no refund eligibility, amount calculation, payout method, approval authority, evidence requirements or timeline; it explicitly requires approved operational policy and owner review before publishing guarantees.
- The base schema has a generic `public.refunds` table linked to `payments`, with amount, reason, gateway refund ID, status and timestamps only. It does not encode COD cash payout approval, payout method/reference/proof, paid timestamp or idempotency identity.
- The generic payment status enum includes refunded/partially-refunded labels, but those labels do not prove cash was paid back. RLS/customer read visibility exists; no purpose-built refund mutation workflow was identified in the inspected migration and route paths.
- Customer one-time COD cancellation is restricted to eligible pending orders before the Kolkata slot deadline, releases inventory and explicitly creates no refund/payment mutation. Subscription cancellation also records `refund_created=false`.
- P6.1 verified COD collection and P6.3 closeout remain separate from any refund payout. Only a verified collection captures COD payment.
- Prior project notes mentioned a 7-working-day refund timeline, but current repository policy does not publish or define when that period starts. Re-confirm before any customer-facing promise.
- **Disposition:** Audit and planning only. No refund RPC, migration, payout, refund/payment-status mutation or policy guarantee is authorized until the owner approves eligibility, amount rules, payout channel, Primary Admin approval flow, evidence, timeline and subscription/return handling.
- All P6 work remains on `feat/p5-closeout`; no P6 merge to `main` before the entire P6 phase is complete and reviewed together. No hosted database migration or production deployment.

### P6.4 owner policy confirmation — 2026-12-06

- Refund destination: internal Dairybuy wallet only; non-withdrawable; usable for future Dairybuy product orders.
- Customer submits cancellation/refund request; Primary Admin reviews and approves/rejects. Wallet credit occurs only after approval and successful atomic ledger commit.
- Full and partial requests are supported. Amount is capped by eligible subscription-day value and money already paid/collected for the linked subscription/order. Unpaid future COD deliveries cannot generate wallet credit.
- Day-level amount uses immutable checkout price snapshots and deterministic allocation of the 30-day plan discount; daily allocations must equal the frozen plan total.
- No cash/bank/UPI payout, Razorpay, online gateway refund, provider webhook/SDK, or source-account refund in P6.
- Current subscription model is COD-per-delivery: future deliveries are pending COD receivables and payment is captured only after verified cash collection. Ordinary future cancelled COD days are unpaid and yield no credit under the paid-money cap.
- No existing wallet ledger was found in the branch tree. Do not repurpose public.refunds; design a separate append-only wallet ledger and atomic future-order debit path.
- Seven-working-day SLA and broader delivered-quality/shortage/return eligibility remain unconfirmed; do not publish guarantees or expand scope without confirmation.
- Detailed revised sequence is recorded in 2026-12-06-dairybuy-p6-4-refund-policy-audit-plan.md.

## Owner-approved P6.4 subscription prepayment and wallet-refund scope — 2026-12-06

P6.4 is expanded to include the subscription payment lifecycle changes required by the owner's clarified business model. This section supersedes any earlier statement that subscription COD is collected per delivery or that P6.4 only documents/defers refunds.

- New 7-day and 30-day subscriptions are full-package prepaid agreements. With current COD, the full package amount is collected by the delivery agent at the first delivery and is verified/recorded as one subscription-level payment. No later delivery creates a separate COD receivable.
- Freeze checkout-time package subtotal, discount, total and deterministic per-day integer-paise allocations. The daily allocations must sum exactly to the package total.
- A delivery cancelled/skipped before its own cutoff is not delivered; its allocated day amount becomes eligible for a customer refund request. Day 5 remains scheduled when only Day 4 is cancelled.
- Full subscription cancellation makes all eligible remaining undelivered day allocations available for refund request. Delivered days are not refundable under this cancellation rule.
- Customer may request full or partial refund up to the eligible unused-day total. Only the Primary Admin may approve/reject. Approval atomically credits a non-withdrawable internal wallet. Wallet funds apply only to future Dairybuy orders.
- Actual verified package collection is required before wallet credit. Cap refunds at the amount collected and the remaining refundable day allocations. No cash withdrawal, manual payout, Razorpay, gateway refund, provider SDK, webhook or online payment integration in P6.
- Future online payment collection can later reuse the same package/day/refund rules but needs separate authorization and provider integration work.
- Current repository uses COD-per-delivery payment receivables; P6.4 must safely migrate the *new-subscription* contract without rewriting historical migrations or silently converting existing subscriptions. Audit legacy subscriptions and keep their old payment behavior intact.
- Customer-facing subscription details, skip/cancel request flow, wallet display/history and public refund policy must change alongside the Primary Admin refund queue and decision UI.
- P6.4 must add database-level tests for upfront collection, day allocations, cancellation cutoffs, paid amount cap, approval-only wallet credit, partial/full requests, idempotency, concurrency, RLS/customer isolation and no withdrawal. No production migration/deployment.


## P6.4 implementation progress — 2026-12-06

P6.4 code is implemented on `feat/p5-closeout` and remains unmerged pending final CI/owner review:

- Full-package COD payment and Primary Admin first-delivery collection; no daily COD receivables for new prepaid subscriptions.
- Deterministic day allocations; scheduler permits the first actual delivery but gates subsequent days until verified package collection.
- Skip/full cancellation to eligible day allocations; customer full/partial refund requests with exact reservations.
- Primary Admin approve/reject; approval atomically credits the internal non-withdrawable wallet.
- Customer wallet history, refund request form, Admin refund queue and collection action.
- Opt-in wallet redemption at future one-time COD checkout, with pre-delivery cancellation restoration.
- Legacy subscriptions remain on their existing per-delivery billing model. COD closeout excludes fully wallet-paid orders with no cash due.
- P6.4 pgTAP contracts and checkout E2E coverage are wired into CI. No production database, deployment or merge change.

**Release gate:** all CI checks must pass on the exact reviewed PR head; then review the complete P6 diff and migration plan. Keep PR #3 open until the owner separately approves merge. No production migration/deployment is authorized.


---

## P6 Remaining Implementation Master Checklist — 2026-12-06

**Execution branch:** `feat/p5-closeout`  
**PR:** #3 — keep open and unmerged until owner review  
**Current reviewed head at planning time:** `671f86af1e119ff97b8bfc3cb9c767c0d1743cae`  
**Current exact-head CI:** `database-rbac` success; `verify` success; `auth-e2e` failed during disposable Supabase startup because host port `54322` was already allocated. Browser tests were skipped. Storefront performance passed. This is an infrastructure/configuration failure, not yet an application test result.

### Completion matrix

| Workstream | Existing implementation | Remaining work / acceptance gate |
|---|---|---|
| P6.0 Baseline and scope | Existing P6 plan, migrations, PR diff and COD contracts inspected | Complete a fresh full-diff/state-machine audit; confirm base branch parity, migration ordering and no hidden online-payment changes |
| P6.1 COD collection | Primary Admin-only DB boundary, server-derived order amount, collection ledger reuse, audit path and pgTAP contract | Validate full behavior and authorization matrix; verify replay/conflict/concurrency and delivery-vs-payment independence; add missing regression/E2E evidence if absent |
| P6.2 Admin collection UX | Admin action/detail UI changed to avoid client amount | Complete browser journey, mobile rendering, stale/replay/error states, and customer/anonymous denial |
| P6.3 COD closeout | Primary Admin aggregate RPC and date/area/slot summary with contract + behavior tests | Verify timezone boundaries, filtering/pagination, pending/unverified/disputed/variance arithmetic and independent SQL totals; complete UI journey |
| P6.4-A Package contract | Owner-approved prepaid COD contract recorded | Verify only new subscriptions use prepaid model and legacy rows remain untouched |
| P6.4-B Package collection | Package-level COD record and first-delivery collection action | Verify amount, collector, idempotency, replay, concurrent collection, first delivery only, and no daily receivables |
| P6.4-C Day allocation/scheduler | Integer-paise frozen allocations and subsequent-delivery gate | Verify 7/30-day allocation sums, deterministic remainder, timezone/cutoff behavior, skipped day isolation, scheduler replay/concurrency and no early next-day delivery |
| P6.4-D Refund requests/wallet | Full/partial requests, reservations, Primary Admin decision, wallet ledger credit | Verify collected-payment cap, exact remaining allocation, pending reservation release, duplicate/concurrent approvals, rejection, atomicity, no withdrawal, RLS and customer isolation |
| P6.4-E Customer UI | Subscription/wallet/refund status surfaces added | Verify all lifecycle states, clear pending-vs-approved distinction, no false "refunded" claim, mobile behavior, ownership and wallet history |
| P6.4-F Admin UI | Refund queue/evidence and approve/reject actions added | Verify immutable evidence, eligible maximum, reason validation, stale decisions, replay, permission denial and success only after DB commit |
| P6.4-G Wallet redemption | One-time COD wallet application and pre-delivery cancellation restoration added | Verify balance locking, partial/full wallet use, no negative balance, exact COD remainder, cancellation restoration exactly once, and closeout exclusion when cash due is zero |
| P6.5 Regression/security/release | pgTAP contracts wired into database job; unit/type/lint/build CI green on latest attempt | Fix CI startup collision; run full exact-head database, verify, E2E, mobile, performance and build gates; review every migration/grant/RLS/search_path and prohibited gateway diff; publish final evidence |

### Ordered implementation sequence

1. **P6-A — Restore trustworthy CI first.** Diagnose why the disposable Supabase database cannot bind `54322` in `auth-e2e`. Inspect `supabase/config.toml`, workflow concurrency and startup helper. Use a deterministic isolated port/project configuration or remove the actual port collision without weakening isolation. Keep bounded startup retries and ensure cleanup. Re-run exact-head CI.
2. **P6-B — Freeze the P6 state-transition and data contract.** Build a source-backed matrix for one-time COD, subscription package COD, delivery state, cash collection, verification, refund request/reservation, wallet credit/debit/reversal and legacy subscription billing. Record actor, preconditions, mutations, replay result and audit event for every transition.
3. **P6-C — Finish P6.1/P6.2.** Complete collection security and Admin UI tests; delivery completion must never capture COD; only the Primary Admin can record/verify collection; browser never supplies financial amount.
4. **P6-D — Finish P6.3.** Reconcile the aggregate closeout against independent SQL for Kolkata date/area/slot and all collection states. Do not create a staff custody workflow or infer handover.
5. **P6-E — Finish P6.4 package lifecycle.** Validate new-vs-legacy coexistence, package first-delivery collection, day allocation, scheduler gate, skip/cancel refund eligibility, refund request reservation, Primary Admin decision and atomic wallet credit.
6. **P6-F — Finish wallet redemption/reversal.** Validate wallet debit at one-time COD checkout, payment amount due, exact-once restore on eligible cancellation and no phantom cash collection.
7. **P6-G — Customer/Admin end-to-end review.** Verify responsive UI and every status/error path against database state; customer isolation and Primary Admin authorization are mandatory.
8. **P6-H — Security and regression closeout.** Review migrations and functions for transaction boundaries, row locks, idempotency, actor derivation, grants, RLS, SECURITY DEFINER search_path, audit atomicity and historical data safety. Run all relevant P3/P4/P5/P6 database suites, unit tests, lint, typecheck, build, Playwright and performance checks.
9. **P6-I — Final report.** Record exact final SHA, all workflow/job IDs and conclusions, changed files, migration list, tested behaviors, known limitations and explicit exclusions. Keep PR #3 open pending separate owner approval.

### Explicitly excluded / release boundaries

- No Razorpay, online gateway, provider SDK, webhook, gateway refund or gateway credentials.
- No cash/bank/UPI refund payout; approved refunds are internal non-withdrawable wallet credits only.
- No new staff roles, second Admin identity or invented cash-custody/handover model.
- No production/hosted Supabase migration, production deployment, production scheduler/configuration change or merge to `main` without separate explicit owner approval.
- Do not rewrite migration history, force-push, or silently convert legacy subscriptions.

### Current execution checkpoint

- P6.1–P6.4 implementation exists in the branch, but implementation presence is not equivalent to phase completion.
- Latest CI database-RBAC and verify jobs succeeded. Auth E2E failed before application build/tests because Docker could not bind `0.0.0.0:54322` (`address already in use`); a prior container image pull also hit registry rate limiting. Performance job succeeded.
- **Next action:** resolve and verify the disposable Supabase port conflict, then resume P6-C in order. No application code should be changed solely to mask this runner failure.


### Execution update — 2026-12-06 (after CI recovery and P6 security review)

- **P6-A passed:** exact commit `2ea3e28db8230ddca9b88ee483bd10cbbd10806e` completed both workflows successfully. Auth run `47666230591`: `database-rbac`, `verify`, `auth-e2e` all success. Performance run `47666230617`: success. Auth E2E now reaches and completes tests after the disposable local Postgres port was isolated to 55432.
- **P6-B role model confirmed:** `private.is_admin_or_owner()` checks the single verified `dairybuy@gmail.com` Admin identity; `private.is_owner()` returns false. P6 RPCs using this guard are Primary Admin-only despite the legacy helper name.
- **P6.1 review:** server derives amount from locked order row; wrapper denies anonymous and private bypass; existing contract test verifies role boundary and authoritative amount. Further behavior coverage remains for replay, rejected/disputed states and reconciliation.
- **P6.3 review:** closeout RPC is Primary Admin guarded, date-range bounded, and derives totals from delivered one-time COD orders + collection ledger. P6.4 migration excludes zero-COD-payable wallet-paid orders. Add a direct regression assertion for a fully wallet-paid delivered order; existing closeout behavior test currently covers 3 normal COD orders, verified/unverified/unrecorded totals and customer denial.
- **P6.4 review finding fixed:** rejected refund decisions previously changed request state but did not create an audit row. The reject branch now writes `subscription.refund.rejected` with old/new state and reason in the same transaction. Added behavior coverage for customer skip → refund request → Primary Admin rejection → no wallet credit + exactly one audit row. Assertion plan checked at 26.
- **P6.4 remaining coverage gaps:** concurrency/duplicate request and decision replay; refund partial allocation across multiple days; wallet-assisted one-time COD partial/full debit and cancellation restoration end-to-end; explicit RLS cross-customer isolation and direct mutation denial; package collection replay conflict and collection-before-first-delivery denial; 30-day deterministic remainder and scheduler no-next-day-before-cash behavior. Contract/static tests exist for several of these, but behavior evidence still needs strengthening.
- **UI review in progress:** refund admin page loads collection/payment/allocation evidence; server actions call guarded RPCs and only report success after RPC returns. Customer wallet page is read-only and scoped by authenticated customer RLS. Finish customer subscription cancellation/refund status UX, mobile and admin workflow E2E checks.
- **Current execution head after audit fix:** `ad892f72595b1b1213c389a187e12de4a453b45f`. CI for this exact head is pending; do not treat the earlier green result as validation of the new rejection-audit change.
- **Next implementation:** wait for exact-head CI; then add P6.3 zero-COD-payable closeout regression, strengthen P6.4 wallet cancellation behavior test, and complete the remaining security/UI checks. PR #3 remains open and unmerged.
