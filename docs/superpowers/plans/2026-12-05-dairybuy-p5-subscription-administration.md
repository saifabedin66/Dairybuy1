# P5 Subscription Administration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close P5 by proving subscription lifecycle, scheduled delivery generation, and Admin delivery operations with behavior-level regressions and usable date-filtered queue navigation.

**Architecture:** Preserve the existing customer RPC and Admin action boundaries, the secret-protected cron route, and Postgres delivery generator. Add database and browser regression coverage around the existing contracts, then make the Admin date-filtered queue page through results beyond its current 100-row cap. Only fix implementation defects proven by those tests.

**Tech Stack:** Next.js 16.4.6, TypeScript, Supabase/Postgres, pgTAP via Supabase CLI, Vitest, Playwright, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-05-p5-subscription-admin-design.md`

## Global Constraints

- Work on the clean continuation branch `feat/p5-closeout`, created from the squash-merged `main`; leave the diverged pre-squash `feat/admin-p0-p8` branch untouched. No merge to `main` or deployment during P5 closeout.
- Keep customer and Admin request paths cookie-scoped and authorization checked; preserve database RPCs as the authority for mutations.
- Preserve idempotency, duplicate prevention, delivery cutoff rules, and Asia/Kolkata date semantics.
- Subscription milk must not reserve physical inventory.
- Do not change P6 payment/refund behavior, hosted Supabase state, production scheduler configuration, or notification scope.
- Do not add an OSS dependency; use existing Supabase CLI, pgTAP, Vitest, and Playwright workflows.
- Any defect requiring an out-of-scope payment, hosted scheduler, or production change returns to the owner before implementation.
- Each task is a separate review and CI gate; no next task starts until the preceding task is reviewed and its applicable checks pass.

## Review Focus

1. Concurrent or retried generation must not create duplicate delivery/order rows or advance one subscription more than once; pin with generator behavior and concurrency tests in Task 2.
2. Lifecycle requests at, before, and after the configured Kolkata cutoff must follow the database rule and replay safely; pin with lifecycle pgTAP cases in Task 1.
3. A customer must not read or mutate another customer's subscription through page, action, or RPC; pin with database and browser access checks in Tasks 1 and 3.
4. A customer/Admin race or stale Admin page must not complete an invalid delivery transition or mark COD collected by delivery completion; pin with behavior/E2E assertions in Tasks 2 and 4.
5. Admin queue navigation across page boundaries must neither omit nor repeat rows, while retaining date/status filters and Admin-only access; pin with service tests and browser checks in Task 4.

---

### Task 1: Lifecycle behavior contract

**Files:**
- Create: `supabase/tests/database/p5_subscription_lifecycle_behaviour.test.sql`
- Modify: `.github/workflows/auth-pr-checks.yml`
- Modify only if a regression exposes a defect: add a new timestamped migration under `supabase/migrations/` and update `src/lib/supabase/types.ts` if an exposed function signature changes.

**Interfaces:**
- Consumes: Existing customer RPCs `pause_subscription(uuid)`, `resume_subscription(uuid)`, `skip_subscription_delivery(uuid,date,text,uuid)`, `cancel_subscription(uuid,text)`, and `change_subscription_item_vendor(uuid,uuid,varchar,date,uuid)`.
- Produces: An executable pgTAP behavior suite proving transition, replay, cutoff, authorization, and audit-event behavior for the current lifecycle contract.

- [x] **Step 1: Add pgTAP assertions for pause/resume state changes and replay.** Verify status, paused/effective dates, end-date extension, lifecycle event count, and the RPC replay result.
- [x] **Step 2: Run `supabase test db supabase/tests/database/p5_subscription_lifecycle_behaviour.test.sql` against disposable Supabase and verify the behavior assertions.** If a regression exposes a defect, require a failing case before changing production code; if existing behavior already satisfies the contract, no production change is needed.
- [x] **Step 3: Add assertions for skip idempotency by date/key, rejection of conflicting keys, invalid/past/out-of-plan dates, configured same-day cutoff, and rejection of assigned or in-progress deliveries.**
- [x] **Step 4: Add assertions for cancellation cutoff and terminal-state behavior, and denial for a different customer; verify lifecycle RPC grants exclude anonymous callers.** Future vendor effective-date and unchanged-price behavior are covered through the Task 3 customer journey.
- [x] **Step 5: No lifecycle defect was exposed, so no migration or server-action fix was required.**
- [x] **Step 6: Run the focused pgTAP suite and adjacent existing tests `stage_b3_subscription_operations_contract.test.sql`, `stage_b_subscription_cod_baseline.test.sql`, and `stage_b_subscription_dual_payment_contract.test.sql`; expected result: all pass.**
- [x] **Step 7: Add the new pgTAP command to the subscription regression section of `.github/workflows/auth-pr-checks.yml`; run YAML/workflow validation used by the repository and review the exact diff.**
- [x] **Step 8: Commit the lifecycle behavior contract and any in-scope fix as one logical task commit.**

### Task 2: Delivery generation, duplicate prevention, and concurrency

**Files:**
- Create: `supabase/tests/database/p5_subscription_delivery_generation_behaviour.test.sql`
- Create: `supabase/tests/concurrency/subscription-delivery-generation-concurrency.sh`
- Modify: `.github/workflows/auth-pr-checks.yml`
- Modify only if a regression exposes a defect: add a new timestamped migration under `supabase/migrations/` and update database types if needed.

**Interfaces:**
- Consumes: `generate_subscription_deliveries(date)` service-role-only RPC, `GET /api/cron/subscription-deliveries`, and the current `(subscription_id, delivery_date, delivery_slot_id)` uniqueness contract.
- Produces: Behavior-level regression proving eligibility, resulting rows, replay, worker concurrency, and scheduler route fail-closed behavior.

- [x] **Step 1: Add pgTAP fixtures and assertions for eligible/ineligible subscriptions.** Covered active COD and verified prepaid eligibility, start/end date bounds, paused subscriptions, skipped dates, and centrally supplied milk inventory invariants. Cancelled status remains covered by the existing lifecycle contract.
- [x] **Step 2: Assert generated delivery and linked order/payment row counts and status snapshots, then invoke the generator again for the same date and assert no duplicate delivery/order rows and correct generated/skipped/replayed counts.**
- [x] **Step 3: Run the focused pgTAP file and verify it catches any missing behavior before changing production SQL.** GitHub CI passed all 27 assertions without exposing a production defect; no SQL change was warranted.
- [x] **Step 4: Add an isolated shell concurrency regression using the repository's disposable Supabase patterns.** The script invokes two workers against one fixture and asserts a single delivery/order, one cursor advance, and clean fixture removal through an exit trap.
- [x] **Step 5: Run the concurrency regression against disposable Supabase.** Local Supabase is unavailable in Termux; the isolated CI database run passed the new regression.
- [x] **Step 6: Extend cron route unit tests for timezone boundary determinism, missing RPC result, and unexpected RPC exception; retain bearer-token fail-closed behavior.**
- [x] **Step 7: Run the focused unit/route tests, full unit suite, new pgTAP suite, and concurrency script.** Local Vitest passed 344 tests and ESLint/shell checks passed; CI passed both database regressions.
- [x] **Step 8: Add both database regressions to `.github/workflows/auth-pr-checks.yml`; commit this task after review.** Commit `47d0553` on `feat/admin-p0-p8`; Auth PR checks run `47506411855` passed on SHA `47d05531040dddd4383d79e2054bf643f4c0c8d4`.

### Task 3: Customer subscription lifecycle journey and isolation

**Files:**
- Create: `e2e/subscription-lifecycle.spec.ts`
- Modify: `e2e/subscription-checkout.spec.ts` only if a shared test helper is extracted without changing its existing assertions.
- Modify: `.github/workflows/auth-pr-checks.yml`
- Modify only if a journey exposes a defect: `src/app/account/subscriptions/actions.ts`, `src/app/account/subscriptions/[id]/page.tsx`, or an in-scope migration.

**Interfaces:**
- Consumes: Existing customer signup/confirmation flow, subscription checkout UI, and lifecycle server action/RPC contracts.
- Produces: A real authenticated customer journey proving 7-day/30-day visibility and lifecycle action behavior through the customer UI, including cross-customer denial.

- [x] **Step 1: Create a confirmed customer and active 7-day subscription through the existing UI/API E2E setup; assert list and detail pages show the owned subscription.**
- [x] **Step 2: Exercise pause then resume from the detail page; assert each success state in the UI and persisted status/date changes through authenticated read-only assertions.**
- [x] **Step 3: Exercise a future delivery skip and future vendor change using same-price eligible fixture vendors; assert the effective delivery/vendor history and replay behavior without creating a second change.**
- [x] **Step 4: Exercise cancellation on an eligible future subscription; assert terminal status and that lifecycle controls are unavailable afterward.** No payment/refund behavior was changed.
- [x] **Step 5: Attempt to open and mutate a second customer's subscription using the first customer's browser session; assert denial/no data change.** The second customer's session and RPC token were used to verify the ownership boundary.
- [x] **Step 6: Run checkout plus lifecycle Playwright journeys in disposable CI.** Auth PR checks run `47513505029` passed.
- [x] **Step 7: Add the new E2E file to the subscription browser-job path filters and ensure it runs in the same disposable Supabase CI job; commit after review.** Commit `6547586` passed all three CI jobs.

### Task 4: Admin delivery calendar queue, paging, and operational journey

**Files:**
- Modify: `src/app/admin/subscription-deliveries/page.tsx`
- Modify: `src/lib/services/admin-subscription-deliveries.ts`
- Modify: `src/lib/services/admin-subscription-deliveries.test.ts`
- Modify: `e2e/admin-p3-mobile-smoke.spec.ts` or create `e2e/admin-subscription-deliveries.spec.ts` if a focused admin test is clearer.
- Modify: `.github/workflows/auth-pr-checks.yml`
- Modify action code only if regression evidence identifies a defect: `src/app/admin/subscription-deliveries/[id]/actions.ts` or its existing test.

**Interfaces:**
- Consumes: Existing Primary Admin guard, delivery date/status filters, detail route, and guarded database transition RPCs.
- Produces: A date-filtered delivery calendar/queue with bounded pagination over all matching rows and a browser-verified dispatch-to-terminal operational flow.

- [x] **Step 1: Extend `parseAdminSubscriptionDeliveryFilters` with a positive, bounded, one-based `page` value and add unit assertions for default, invalid, negative, and oversized page values while preserving valid date/status filters.** Fixed at 50 rows per page.
- [x] **Step 2: Update the queue query to request an exact count and bounded page; preserve date semantics and show scope, result range, total, and previous/next controls.** Existing detail links remain available.
- [x] **Step 3: Add Vitest cases for non-overlapping page boundaries, invalid page fallback, and filter-preserving navigation.**
- [x] **Step 4: Add Primary Admin E2E coverage for filtered pagination over 51 fixture rows, dispatch, completion/failure terminal guards, and COD remaining pending without a collection record.**
- [x] **Step 5: Confirm existing customer-auth E2E covers both queue and detail route denial.** Request actions continue to use the Admin guard and no service-role client was added.
- [x] **Step 6: Run focused Vitest suites (17 tests passed); wire the focused Playwright journey into disposable CI.**
- [x] **Step 7: Add the Admin E2E journey to the CI browser job and assert responsive queue rendering at 390px.**
- [x] **Step 8: Finish the focused Admin Playwright journey and confirm all result states.** On PR #2 head `d7436883695f3d93887cc492c045d3b098896cde`, Auth CI run `47545245049` passed `auth-e2e`, including queue paging, dispatch, completion, failure, and COD-pending assertions. Performance run `47545244922` passed `load-smoke`. Any subsequent changes require a fresh exact-SHA CI gate.

### Task 5: P5 final gate and roadmap reconciliation

**Files:**
- Modify: `docs/ADMIN_P0_P8_EXECUTION_PLAN.md`
- Modify: `.github/workflows/auth-pr-checks.yml` only if prior task changes leave a missing command/gate.
- Modify: `docs/superpowers/plans/2026-12-05-dairybuy-p5-subscription-administration.md` to record completed task state and evidence after implementation.

**Interfaces:**
- Consumes: Passing outputs from Tasks 1–4 and the reviewed P5 design.
- Produces: A P5 roadmap status that accurately records authorization, implementation, test evidence, known gaps, and the exact reviewed branch head.

**Continuation checkpoint (2026-12-05, pre-fix run `47520033966`, failing head `9d3efe802be1e89f8152a41c9f64520d380281f5`):** Tasks 1–3 have green CI evidence. Task 4 queue paging, authorization, dispatch and completion passed. The Admin E2E failure was caused by the test attempting to fail a still-`scheduled` delivery; the database correctly permits failure only after assignment/dispatch (`assigned` or `out_for_delivery`). The test journey is corrected to dispatch before failure. A separate audit found that completion could consume stale legacy physical reservation movements for centrally supplied milk; a forward-only migration now rejects that state before the inventory loop, with a pgTAP function-order assertion. The exact corrected head still requires CI verification. Previous run `47520033966`: `verify` and `database-rbac` passed; `auth-e2e` failed only at the invalid scheduled-to-failed test transition. No production deployment, hosted database action or scheduler change occurred.

- [x] **Step 1: Update the roadmap authorization statement to reflect P5 authorization while keeping P6–P8 roadmap-only; document the clean continuation branch required after the squash merge.**
- [x] **Step 2: Run lint, typecheck, unit tests, focused P5 pgTAP/concurrency checks, subscription/Admin Playwright journeys, and production build.** Exact-head CI run `47551190286` passed `verify`, `database-rbac`, and `auth-e2e`; performance run `47551190206` passed `load-smoke` on `d4583b9f1c66a6175793283b15280ba0f5e65d88`.
- [x] **Step 3: Inspect the complete diff, forward-only migrations, function security/grants/search-path preservation, RLS boundaries, generated types, workflow path filters, and branch status.** Reviewed all 9 changed files; both stale-reservation guards are inserted before inventory loops and the behavioral regression proves both RPCs reject without stock, ledger, or delivery mutation. No generated signature changed. Workflow paths include the changed source, E2E, docs, migration and database-test paths. No hosted database or production setting was changed.
- [x] **Step 4: Re-run applicable GitHub CI on the exact final SHA.** Head `d4583b9f1c66a6175793283b15280ba0f5e65d88`; Auth run `47551190286` (`database-rbac`, `verify`, `auth-e2e`) and performance run `47551190206` (`load-smoke`) all succeeded.
- [x] **Step 5: Commit the roadmap and final evidence update.** Final evidence is recorded in this plan and roadmap. P5 implementation is ready for owner review; PR #2 remains open and unmerged. Stop before P6 until separately authorized; do not deploy.

## P5 Exit Criteria

- Lifecycle transition, replay, cutoff, and customer/Admin isolation behavior passes in disposable local Supabase.
- Delivery generation passes eligibility, duplicate prevention, same-date replay, and concurrent worker tests.
- Customer browser journeys prove 7-day/30-day plans and lifecycle actions with cross-customer isolation.
- Primary Admin can filter and page through the complete subscription delivery schedule and perform only valid delivery transitions.
- Delivery completion does not record COD cash collection.
- Lint, typecheck, unit, relevant pgTAP, concurrency, E2E, and build gates pass on the exact reviewed branch head; any unrelated failures are identified and resolved or explicitly reported before phase completion.
- No merge, hosted database migration, production scheduler change, or deployment occurs under this plan.


**P5 closeout addendum (2026-12-05):** The Admin E2E journey is now green on PR #2's verified head `d7436883695f3d93887cc492c045d3b098896cde`. The final inventory audit found the same stale legacy reservation risk on the failed-delivery RPC: the earlier P5 migration permits zero releases for all-milk deliveries but would still release stale legacy reservation movements if present. A forward-only guard has now been added in `20261205160000_p5_reject_legacy_milk_reservations_on_failure.sql`, with a P4.1 pgTAP structural assertion. This new migration and test have not yet run in CI; the next gate must verify them on the new exact head. The pgTAP guard assertions are structural, not yet a behavioral stale-movement/unchanged-stock proof.


**Final P5 gate (2026-12-05):** All five Task 5 gates are complete on `d4583b9f1c66a6175793283b15280ba0f5e65d88`. PR #2 contains 9 changed files and is 15 commits ahead of `main` with no behind commits. Exact-head Auth CI `47551190286` passed all 3 jobs (`database-rbac`, `verify`, `auth-e2e`); performance CI `47551190206` passed `load-smoke`. The P5 behavior suite proves stale physical milk reservation movements block both completion and failure before inventory mutation. P5 implementation scope is complete and awaiting owner review; PR #2 is not merged. No hosted Supabase, production scheduler, settings, or deployment was changed. P6–P8 remain roadmap-only and require separate explicit authorization.


## Owner closeout confirmation (2026-12-06)

- P5 is formally complete and closed.
- PR #2 was squash-merged into `main`; merge commit: `4d8b852fe7328251572928f82c554b7bda01bf5d`.
- Post-merge Auth CI run `47554247077` completed successfully: `database-rbac`, `verify`, and `auth-e2e` all passed.
- Production health verification run `47554247104` completed successfully.
- No production deployment, hosted Supabase migration, or scheduler/configuration change was performed.
- P6 has now been separately authorized with a strict COD-only scope; Razorpay and all online payment gateway integration are excluded.
