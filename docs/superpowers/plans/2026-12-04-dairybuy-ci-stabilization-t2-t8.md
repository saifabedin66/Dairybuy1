# Dairybuy CI Stabilization and T2–T8 Completion Plan

> **For agentic workers:** Follow the approved Superpowers workflow: systematic-debugging for every failure, TDD for every behavior fix, executing-plans task-by-task, and verification-before-completion before each gate. No subagent runner is exposed in this session; do not claim agents were dispatched.

**Goal:** Complete the authorized Dairybuy P3 remediation tasks T2–T8 while reducing repeated CI cycles through evidence-led failure isolation and reliable test reporting.

**Architecture:** Keep the existing Next.js 16 / Node 22 / Supabase / pgTAP / Playwright stack. First fix confirmed test and type errors, then standardize Admin authorization, close the E2E and database coverage gaps, and only then make narrowly scoped CI reliability improvements. Keep all tests against disposable local Supabase; production remains untouched.

**Tech Stack:** GitHub Actions, Node.js 22, TypeScript, Next.js, Supabase CLI 3.5.0, PostgreSQL/pgTAP, Playwright 1.65.

**Spec:** `docs/ADMIN_P0_P8_EXECUTION_PLAN.md` and the approved T1–T8 execution blueprint in conversation context.

## Latest execution status — 2026-12-04

- **T1–T5:** complete. T5's five database regression files are wired into `.github/workflows/auth-pr-checks.yml`; the stale cart fixture price was replaced with the authoritative catalogue price. Original T5 gate passed on commit `66531fdee1eeaeccb1f2ceb9cd772e9fd1be60de`.
- **T6:** complete and verified. Added `.github/scripts/start-supabase-with-retry.sh` plus a no-Docker contract test. Only registry rate-limit signatures are retried (3 attempts, 15s/30s backoff); deterministic startup failures fail immediately. Updated checkout/setup-node/setup-python majors and pinned production Supabase CLI setup to `3.5.0`. Final-head verify confirms shell syntax, retry behavior, workflow YAML, lint, TypeScript, unit tests and production build.
- **T6 non-blocking compatibility notes:** `actions/upload-artifact@v5` is the latest release available on 2026-12-04, but the runner logs that it is forcing this action's Node 20 declaration onto Node 24. Keep v5 for now and move to v6 when that release becomes available. Supabase CLI 3.5.0 identified `auth.email.enable_signup` as deprecated; `supabase/config.toml` now uses the CLI-prescribed `auth.email.enabled = true`, while global `[auth].enable_signup = true` remains unchanged. The final-head CI rerun verifies this config migration.
- **T7:** read-only audit and documentation/configuration corrections complete. The historical Admin spec now matches one Primary Admin login plus recovery contact only. Hostinger hPanel is the sole production cron scheduler; obsolete `vercel.json` was removed. A read-only Hostinger check confirmed the existing subscription cron at `45 18 * * *` (00:15 Asia/Kolkata); its 179-character command reads `CRON_SECRET` from the deployed app `.env`, with no literal secret or service-role key in the command. The cron was not manually triggered.
- **T7 production migration blocker:** live read-only Supabase ledger comparison on 2026-12-04 found main at 71 SQL files, Dev at 67 records and Production at 70 records. Dev alias `20261127145811` functionally matches main `20261127165343` (the table COMMENT wording differs); Dev is also missing four main versions. Production aliases `20261130173400` and `20261130173405` functionally match main migrations `20261128090000` and `20261130210000` after whitespace/comment normalization. Production version `20261201114811` matches the current source body despite a stored-name mismatch. After alias canonicalization, the only actual Production migration absent from main parity is `20261202120000_extend_first_order_250ml_offer_to_canteen.sql`; it expands the free 250 ml first-order offer to Canteen Milk, outside the currently approved Cow/Buffalo-only offer scope. Do not apply it without explicit owner approval. Existing production migration workflows still contain stale 68/69 source-file and 67/68 ledger preflight assumptions; do not run them or bypass their guards. No hosted migration, SQL write, history repair, production setting change or deployment was performed.
- **T8:** complete and reverified on exact latest PR head `22431a33a4c23cbd4b942b462d68278aa79bad95`. Auth PR checks [#47302268001](https://github.com/editorsasaQs/Dairybuy1/actions/runs/47302268001) succeeded: Verify 14/14, Database/RBAC 47/47, and Auth E2E all customer auth/checkout, mobile navigation, COD cash/handover, Primary Admin mobile workspace, catalogue/vendor/pricing, persisted COD state and subscription journeys passed (failure-only diagnostics were correctly skipped). Storefront performance [#47302267987](https://github.com/editorsasaQs/Dairybuy1/actions/runs/47302267987) succeeded: all five routes passed 100-concurrent, 15-second benchmarks with zero errors, timeouts or non-2xx responses; p97.5 latency was 176 ms (home), 792 ms (products), 80 ms (milk), 102 ms (catalogue API) and 86 ms (milk-vendors API).
- **Merge/deploy:** not performed. PR #1 remains open and draft. T8's CI exit gate is green, but the separate hosted migration-ledger reconciliation remains a production-release blocker.

## Global Constraints

- Work only in `editorsasaQs/Dairybuy1`, branch `feat/admin-p0-p8`.
- Preserve one Primary/Super Admin login; Recovery Admin remains a recovery contact only.
- P0–P3 remediation T1–T8 only; P4–P8 remain roadmap-only.
- Never weaken RLS, SECURITY DEFINER boundaries, pinned search_path, authorization checks, or meaningful test assertions to obtain green CI.
- Use only disposable local Supabase for CI/database tests; never supply hosted project refs, remote flags, production passwords, or production access tokens.
- No merge, production deploy, hosted migration, production Auth/config change, or secrets/branch-protection mutation without separate explicit approval.
- Preserve Node.js 22.x and the locked dependency graph unless evidence requires a reviewed change.
- Redact credentials and personal data from diagnostics; never print secret values.
- A CI gate passes only on the exact reviewed branch HEAD SHA with every required job green.

## Review Focus

1. Missing JWT claims in SQL tests must be fixed in test setup, never by removing auth checks from database functions.
2. Nullable Supabase query results must be narrowed before property access; do not hide nullability with unsafe casts.
3. Admin pages must enforce the same single-Primary-Admin rule as the shared server-only authorization helper.
4. E2E tests must prove persisted database state and customer-visible behavior, not merely match incidental page text.
5. Infrastructure retries must be bounded and must not retry application assertions or mask deterministic failures.

---

## Current CI evidence (run 47272843590, head e6e9fc92836533c9562ca4dffc5fe56bf82366b1)

- `database-rbac`: the P3.3 test calls `public.get_my_unhanded_cod_collections()` at test line 100 before setting `request.jwt.claim.sub` and before `SET LOCAL ROLE authenticated`. The function correctly raises `Authentication required`. Existing Primary Admin fixture identity is `c1111111-1111-4111-8111-111111111111`; the test already establishes this identity later in the same file.
- `verify`: TypeScript rejects `dispatchedOrder.data.status` because Supabase's `.single()` result data can be null.
- `auth-e2e`: its build repeats the same TypeScript error before browser tests start. Therefore the earlier customer delivery-confirmation UI symptom has not yet been re-tested by this run.
- Supabase registry emitted a rate-limit retry message during image pulls, but the job proceeded to execute database tests; this is not the root cause of the current database failure.

## Task 2 — Stabilize P3.3 security regression and unblock the E2E diagnostic

**Files**
- Modify: `supabase/tests/database/p3_3_cod_cash_operations.test.sql`
- Modify: `e2e/cod-customer-journey.spec.ts`
- Do not modify: COD production function authorization or grants to accommodate the test.

**Steps**
- [x] Move the unhanded-collections result-shape assertion to the authenticated Primary Admin fixture section, after the test sets the Primary Admin JWT claims and `SET LOCAL ROLE authenticated`.
- [x] Keep the assertion against the public wrapper and preserve the test's planned assertion count.
- [x] Add an explicit null guard for `dispatchedOrder.data` before reading `.status`; retain the exact persisted status and customer ownership assertions.
- [x] Review the diff for accidental secret output and unsafe privilege changes.
- [x] Push one logical T2 fix commit and inspect all jobs on its exact SHA.
- [x] If the build and DB tests pass, let the customer COD journey run. Diagnose the delivery-confirmation symptom using the captured HTTP status, final URL, rendered page text, and persisted order state. Do not assume a UI bug until this evidence is available.
- [x] T2 exits only when the P3.3 pgTAP test, TypeScript, build, and all applicable CI jobs are green.

## Task 3 — Standardize the six Admin server pages

**Files**
- Modify: `src/app/admin/page.tsx`
- Modify: `src/app/admin/customers/page.tsx`
- Modify: `src/app/admin/customers/[id]/page.tsx`
- Modify: `src/app/admin/inventory/page.tsx`
- Modify: `src/app/admin/subscription-deliveries/page.tsx`
- Modify: `src/app/admin/subscription-deliveries/[id]/page.tsx`
- Reuse: `src/lib/services/admin-authorization.ts` (`requireAdmin`, `getAdminContext`)
- Tests: extend the existing Admin authorization/E2E coverage after inspecting current fixtures and route behavior.

**Steps**
- [x] Compare all six inline authorization implementations with the shared server-only helper and Admin layout.
- [x] Write/extend denial tests for unauthenticated and ordinary customer identities, and positive coverage for the canonical Primary Admin.
- [x] Replace duplicate role lookups with `requireAdmin` where the route semantics match; preserve route-specific redirect/not-found behavior and cookie-scoped Supabase access.
- [x] Verify no service-role client is introduced and no legacy role grants privilege.
- [x] Run lint, typecheck, targeted tests, Admin E2E, and the full CI gate.

## Task 4 — Close COD customer journey regression

**Files**
- Review: `e2e/cod-customer-journey.spec.ts`
- Review relevant customer order detail page, delivery-confirmation component/API, Admin dispatch action, and database transition RPC.
- Existing snapshot fix: `7563c25d4a99d6844e2a8adf1e3c81f94a2e9c97`.

**Steps**
- [x] Use the T2 diagnostic run to identify whether dispatch persistence, order ownership, page response, or button eligibility is failing.
- [x] Reproduce the exact failure before changing application code.
- [x] Add/adjust a regression assertion that fails for the confirmed root cause.
- [x] Make the smallest production-code or test correction justified by the evidence.
- [x] Verify customer delivery confirmation, COD pending-payment state, and Admin cash-collection entry point end-to-end.

## Task 5 — Execute and wire the five currently unwired database regressions

**Files**
- `supabase/tests/database/customer_admin_role_boundary.test.sql`
- `supabase/tests/database/customer_cart_mutation_isolation.test.sql`
- `supabase/tests/database/final_delivery_cancellation_policy.test.sql`
- `supabase/tests/database/rls_auth_initplan_optimization.test.sql`
- `supabase/tests/database/unindexed_foreign_key_indexes.test.sql`
- Modify: `.github/workflows/auth-pr-checks.yml`

**Steps**
- [x] Run each SQL file individually against a fresh/disposable local Supabase database.
- [x] For every failure, inspect schema/migrations and the complete pgTAP output; fix the actual schema/test mismatch, not the expected security behavior.
- [x] Add all five passing tests to CI.
- [x] Make the CI step report every test's result even if an earlier independent SQL file fails; final exit status must still fail if any test fails.
- [x] Verify the tests remain isolated and rollback their fixtures.

## Task 6 — CI runtime and diagnostics reliability

**Files**
- Review/modify only as justified: `.github/workflows/auth-pr-checks.yml`, `playwright.config.ts`, and any focused test helper.
- Keep action and CLI versions pinned to reviewed versions.

**Steps**
- [x] Map job dependencies and duplicated work. Run cheap static checks before expensive local Supabase/Playwright setup where that prevents wasted runs, without hiding independent database failures.
- [x] Ensure Playwright failure artifacts include trace, screenshot, and report, with credentials redacted.
- [x] Review Supabase CLI image-pull rate-limit behavior. Add only a bounded retry for transient infrastructure startup/pull errors if needed; never retry deterministic SQL, build, or browser assertions.
- [x] Confirm concurrency cancellation only supersedes older runs for the same PR/branch and does not cancel unrelated work.
- [x] Validate workflow YAML and all changed commands on CI.

## Task 7 — Final documentation and configuration audit

- [x] Search for hardcoded Primary Admin identity references and verify they match the single approved identity model.
- [x] Review migration ordering, duplicate/overlapping migration definitions, grants, SECURITY DEFINER/search_path, and production-safety boundaries.
- [x] Review Hostinger cron requirements and runtime compatibility without changing production configuration.
- [x] Identify stale docs, obsolete Vercel assumptions, and inconsistent branch/repository references.
- [x] Update only confirmed stale documentation/configuration; do not remove valid compatibility settings by guess.

## Task 8 — Full P3 exit gate

- [x] Run the complete relevant CI suite on the final exact branch SHA.
- [x] Require Verify, Database/RBAC, Auth E2E, mobile Admin E2E, COD lifecycle, concurrency, and build checks to pass.
- [x] Review all changed files and migrations for security, regression, and scope compliance.
- [x] Publish a handover with commit SHAs, CI run URLs, tests executed, results, and remaining risks.
- [x] Stop before merge/deploy/hosted migration; request separate approval for those operations.

## CI improvement principles adopted from open-source references

- Use Playwright's CI reports/traces and failure artifacts to diagnose browser failures from evidence rather than increasing timeouts.
- Use Supabase's local CLI + pgTAP workflow for repeatable database verification; never point tests at production.
- Use Superpowers' systematic-debugging → TDD red/green → verification-before-completion cycle for every deterministic failure.
- Prefer a small number of explicit, independently reported test groups over blind whole-workflow reruns.
