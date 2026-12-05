# P5 Subscription Administration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close P5 by proving subscription lifecycle, scheduled delivery generation, and Admin delivery operations with behavior-level regressions and usable date-filtered queue navigation.

**Architecture:** Preserve the existing customer RPC and Admin action boundaries, the secret-protected cron route, and Postgres delivery generator. Add database and browser regression coverage around the existing contracts, then make the Admin date-filtered queue page through results beyond its current 100-row cap. Only fix implementation defects proven by those tests.

**Tech Stack:** Next.js 16.4.6, TypeScript, Supabase/Postgres, pgTAP via Supabase CLI, Vitest, Playwright, GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-05-p5-subscription-admin-design.md`

## Global Constraints

- Work on `feat/admin-p0-p8`; no phase branches, merge to `main`, or deployment.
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

- [ ] **Step 1: Add pgTAP assertions for pause/resume state changes and replay.** Verify status, paused/effective dates, end-date extension, lifecycle event count, and the RPC replay result.
- [ ] **Step 2: Run `supabase test db supabase/tests/database/p5_subscription_lifecycle_behaviour.test.sql` against disposable local Supabase and confirm the uncovered assertions fail for the expected reason.**
- [ ] **Step 3: Add assertions for skip idempotency by date/key, rejection of conflicting keys, invalid/past/out-of-plan dates, configured same-day cutoff, and rejection of assigned or in-progress deliveries.**
- [ ] **Step 4: Add assertions for cancellation cutoff and terminal-state behavior, future vendor effective-date behavior, unchanged agreed per-delivery price, and denial for a different customer/anonymous caller.** Keep any current policy distinctions from the SQL RPCs explicit in test names.
- [ ] **Step 5: If the tests expose a defect, write the failing case first, then make the smallest forward-only migration or server-action fix.** Preserve RPC signatures and grants unless a tested security defect requires otherwise; do not edit historical migrations.
- [ ] **Step 6: Run the focused pgTAP suite and adjacent existing tests `stage_b3_subscription_operations_contract.test.sql`, `stage_b_subscription_cod_baseline.test.sql`, and `stage_b_subscription_dual_payment_contract.test.sql`; expected result: all pass.**
- [ ] **Step 7: Add the new pgTAP command to the subscription regression section of `.github/workflows/auth-pr-checks.yml`; run YAML/workflow validation used by the repository and review the exact diff.**
- [ ] **Step 8: Commit the lifecycle behavior contract and any in-scope fix as one logical task commit.**

### Task 2: Delivery generation, duplicate prevention, and concurrency

**Files:**
- Create: `supabase/tests/database/p5_subscription_delivery_generation_behaviour.test.sql`
- Create: `supabase/tests/concurrency/subscription-delivery-generation-concurrency.sh`
- Modify: `.github/workflows/auth-pr-checks.yml`
- Modify only if a regression exposes a defect: add a new timestamped migration under `supabase/migrations/` and update database types if needed.

**Interfaces:**
- Consumes: `generate_subscription_deliveries(date)` service-role-only RPC, `GET /api/cron/subscription-deliveries`, and the current `(subscription_id, delivery_date, delivery_slot_id)` uniqueness contract.
- Produces: Behavior-level regression proving eligibility, resulting rows, replay, worker concurrency, and scheduler route fail-closed behavior.

- [ ] **Step 1: Add pgTAP fixtures and assertions for eligible/ineligible subscriptions.** Cover active status, verified online eligibility and the current COD eligibility contract, start/end date bounds, paused/cancelled subscriptions, already-skipped dates, and centrally supplied milk inventory invariants.
- [ ] **Step 2: Assert generated delivery and linked order/payment row counts and status snapshots, then invoke the generator again for the same date and assert no duplicate delivery/order rows and correct generated/skipped/replayed counts.**
- [ ] **Step 3: Run the focused pgTAP file and verify it catches any missing behavior before changing production SQL.**
- [ ] **Step 4: Add an isolated shell concurrency regression using the repository's disposable Supabase patterns.** Invoke generation simultaneously for the same eligible fixture and assert at most one delivery/order per subscription/date/slot, one next-delivery advancement, no duplicate lifecycle/audit effects, and safe retry after a worker lock skip. Clean up all fixture rows with a trap.
- [ ] **Step 5: Run `bash supabase/tests/concurrency/subscription-delivery-generation-concurrency.sh` repeatedly against local Supabase; expected result: deterministic pass with fixture cleanup after success or failure.**
- [ ] **Step 6: Extend cron route unit tests for timezone boundary determinism (extract an injectable date helper if needed), malformed/missing RPC result, and unexpected RPC exception; retain bearer-token fail-closed behavior.**
- [ ] **Step 7: Run `npx vitest run src/app/api/cron/subscription-deliveries/route.test.ts`, the new pgTAP suite, and the concurrency script.** If a defect is proven, make only the minimal forward-only database or route fix and rerun the failing checks.
- [ ] **Step 8: Add both database regressions to `.github/workflows/auth-pr-checks.yml`; commit this task after review.**

### Task 3: Customer subscription lifecycle journey and isolation

**Files:**
- Create: `e2e/subscription-lifecycle.spec.ts`
- Modify: `e2e/subscription-checkout.spec.ts` only if a shared test helper is extracted without changing its existing assertions.
- Modify: `.github/workflows/auth-pr-checks.yml`
- Modify only if a journey exposes a defect: `src/app/account/subscriptions/actions.ts`, `src/app/account/subscriptions/[id]/page.tsx`, or an in-scope migration.

**Interfaces:**
- Consumes: Existing customer signup/confirmation flow, subscription checkout UI, and lifecycle server action/RPC contracts.
- Produces: A real authenticated customer journey proving 7-day/30-day visibility and lifecycle action behavior through the customer UI, including cross-customer denial.

- [ ] **Step 1: Create a confirmed customer and active 7-day subscription through the existing UI/API E2E setup; assert list and detail pages show the owned subscription.**
- [ ] **Step 2: Exercise pause then resume from the detail page; assert each success state in the UI and persisted status/date changes through authenticated read-only assertions.**
- [ ] **Step 3: Exercise a future delivery skip and future vendor change using same-price eligible fixture vendors; assert the effective delivery/vendor history and replay behavior without creating a second change.**
- [ ] **Step 4: Exercise cancellation on an eligible future subscription; assert terminal status and that lifecycle controls are unavailable afterward.** Do not test or modify payment/refund outcomes in this phase.
- [ ] **Step 5: Attempt to open and mutate a second customer's subscription using the first customer's browser session; assert denial/no data change.**
- [ ] **Step 6: Run `npx playwright test e2e/subscription-checkout.spec.ts e2e/subscription-lifecycle.spec.ts`; expected result: existing checkout journeys and new lifecycle/isolation journeys pass.**
- [ ] **Step 7: Add the new E2E file to the subscription browser-job path filters and ensure it runs in the same disposable Supabase CI job; commit after review.**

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

- [ ] **Step 1: Extend `parseAdminSubscriptionDeliveryFilters` with a positive, bounded, one-based `page` value and add unit assertions for default, invalid, negative, and oversized page values while preserving valid date/status filters.** Use a fixed 50 rows per page.
- [ ] **Step 2: Update the queue query to request an exact count with `.select(..., { count: "exact" })` and the bounded page with `.range((page - 1) * 50, page * 50 - 1)`; preserve Asia/Kolkata default date semantics and show the current date/status scope, result range, total, and previous/next controls.** Keep the date filter as calendar navigation and preserve the existing detail links.
- [ ] **Step 3: Add Vitest cases that prove page boundaries do not overlap, invalid page input falls back safely, and date/status filters survive page navigation.**
- [ ] **Step 4: Add Primary Admin E2E coverage for date/status filtering, page navigation with more than one page of fixtures, dispatch, completion/failure guards, and COD remaining pending until the separate cash-collection operation.** Verify terminal states expose no further actions.
- [ ] **Step 5: Extend customer-auth denial coverage for both Admin subscription-delivery routes/actions if the existing `e2e/auth.spec.ts` does not already exercise each boundary.** No service-role client may be introduced into these request paths.
- [ ] **Step 6: Run `npx vitest run src/lib/services/admin-subscription-deliveries.test.ts 'src/app/admin/subscription-deliveries/[id]/actions.test.ts'` and the focused Playwright spec.**
- [ ] **Step 7: Add the focused Admin E2E spec to the CI browser job and review responsive behavior at the existing mobile smoke viewport; commit after review.**

### Task 5: P5 final gate and roadmap reconciliation

**Files:**
- Modify: `docs/ADMIN_P0_P8_EXECUTION_PLAN.md`
- Modify: `.github/workflows/auth-pr-checks.yml` only if prior task changes leave a missing command/gate.
- Modify: `docs/superpowers/plans/2026-12-05-dairybuy-p5-subscription-administration.md` to record completed task state and evidence after implementation.

**Interfaces:**
- Consumes: Passing outputs from Tasks 1–4 and the reviewed P5 design.
- Produces: A P5 roadmap status that accurately records authorization, implementation, test evidence, known gaps, and the exact reviewed branch head.

- [ ] **Step 1: Update the roadmap authorization statement to reflect P5 authorization while keeping P6–P8 roadmap-only and retaining the locked same-branch workflow.**
- [ ] **Step 2: Run `npm run lint`, `npm run typecheck`, `npm test`, focused P5 pgTAP and concurrency checks, all relevant subscription/Admin Playwright journeys, and `npm run build`; record actual output and any existing unrelated failure explicitly.**
- [ ] **Step 3: Inspect the complete diff, all forward-only migrations, function grants/search paths, RLS, generated types, workflow path filters, and branch status; verify no production setting or hosted database changed.**
- [ ] **Step 4: Re-run the applicable GitHub CI checks on the exact final SHA and record the SHA and check results in the phase report.**
- [ ] **Step 5: Commit the roadmap and final evidence update. Stop for owner review before advancing to P6; do not merge or deploy.**

## P5 Exit Criteria

- Lifecycle transition, replay, cutoff, and customer/Admin isolation behavior passes in disposable local Supabase.
- Delivery generation passes eligibility, duplicate prevention, same-date replay, and concurrent worker tests.
- Customer browser journeys prove 7-day/30-day plans and lifecycle actions with cross-customer isolation.
- Primary Admin can filter and page through the complete subscription delivery schedule and perform only valid delivery transitions.
- Delivery completion does not record COD cash collection.
- Lint, typecheck, unit, relevant pgTAP, concurrency, E2E, and build gates pass on the exact reviewed branch head; any unrelated failures are identified and resolved or explicitly reported before phase completion.
- No merge, hosted database migration, production scheduler change, or deployment occurs under this plan.
