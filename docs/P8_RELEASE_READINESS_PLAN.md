# P8 — Final Verification & Release Readiness

**Status:** Owner-approved 2026-12-08; active on `feat/p8-release-readiness`  
**Baseline:** `main` at `1e39f0cde2eedf366d3b6783c2519ab86e5e9adc`  
**Production operations:** Out of scope for this phase branch. No hosted migration, production write, DNS/hosting change, scheduler invocation, or deployment is authorized by this P8 approval.

## P8 execution order

Each task is implemented and reviewed separately. Run the relevant checks and inspect CI on the exact task head before advancing.

1. **P8.1 — Baseline and release-risk audit** (COMPLETE)
   - Record exact main SHA, post-merge CI, current E2E inventory, migration count and release workflow hazards.
   - Separate repository evidence from hosted-state evidence; never infer schema parity from green application CI.
2. **P8.2 — Migration workflow safety** (COMPLETE)
   - Replace hard-coded historical migration counts and pending-version assumptions with generated, ordered manifests and explicit fail-closed preflight contracts.
   - Fix contradictory confirmation tokens and ensure every production write workflow requires its exact environment/branch/approval gate.
   - Add offline/static regression tests for migration manifest generation, prefix checks, unexpected aliases, stale counts and confirmation-token mismatches.
   - Do not dispatch production workflows or access/write hosted databases.
3. **P8.3 — Admin E2E completeness** (COMPLETE)
   - Added authenticated Primary Admin browser coverage for Reports, report filters/CSV exports, COD reconciliation navigation, Inventory report, Refunds & Wallet report, Settings inventory and denial for anonymous/customer sessions.
   - Strengthened CSV assertions for all six exportable reports: exact filename, expected header fields and date-filter columns where the export schema includes them.
   - Tests run on disposable local Supabase only.
4. **P8.4 — Mobile and accessibility** (COMPLETE)
   - Added `e2e/p8-mobile-accessibility.spec.ts` for customer login and Primary Admin phone/tablet journeys.
   - Verified accessible labels/autocomplete, keyboard focus, password-toggle state, error announcements, landmarks, no horizontal overflow and Reports navigation contrast.
   - Improved mobile Admin navigation with explicit accessible labels, 44px minimum touch targets and visible keyboard focus.
   - Exact-head Auth PR checks run `48037885316` and Storefront performance regression run `48037885243` passed on `afa98d83d8a11d4ae78341357010647f78ad6aad`; Auth jobs `verify`, `database-rbac`, `auth-e2e` and performance job `load-smoke` all succeeded.
   - Supabase startup exclusion regression guard now rejects legacy `inbucket` in favour of current CLI service name `mailpit`.
5. **P8.5 — Security/RLS and regression**
   - Re-run and extend database/RBAC/RLS, SECURITY DEFINER, grants, customer isolation, audit immutability and CSV access checks.
   - Review dependency advisories and secret-handling boundaries; never print secret values or expose them in client bundles/logs.
6. **P8.6 — Performance and deployment compatibility**
   - Review storefront/Admin performance budgets and current performance workflow evidence.
   - Validate Node 22 / Next.js standalone or standard Node server assumptions against Hostinger's supported deployment model using read-only checks.
   - Reconcile release checklist facts with current repository state and mark all unverified hosted facts explicitly.
7. **P8.7 — Release documentation and final gate**
   - Produce exact release notes, migration manifest, rollback/recovery checklist, deployment sequence, health checks and post-release smoke plan.
   - Final P8 PR must have green exact-head CI and complete diff/security review. Merge requires owner approval; production rollout still requires separate explicit approval.


## P8.4 closeout evidence (2026-12-08)

- Exact reviewed PR head: `afa98d83d8a11d4ae78341357010647f78ad6aad`.
- Auth PR checks run `48037885316` and Storefront performance regression run `48037885243`; both concluded `success` on this exact head.
- Auth jobs `verify`, `database-rbac`, `auth-e2e` and performance job `load-smoke` all concluded `success`.
- The new mobile/accessibility browser suite passed for customer login at 390×844, Primary Admin reports/settings/COD routes at 390×844 and Admin reports at 768×1024.
- The E2E contrast helper supports CSS Color 4 values through browser canvas parsing and handles SVG/HTML element types correctly.
- Workflow Supabase startup now excludes Mailpit using the Supabase CLI 3.5.0 service identifier; a regression guard rejects the obsolete `inbucket` name.
- No production database, hosted migration, deployment, DNS/hosting change or live customer data was accessed or changed.

## P8.3 closeout evidence (2026-12-08)

- Exact reviewed PR head: `2ecd93e625e1eb0b816c59ef99503ed196b58eb4` on `feat/p8-release-readiness`.
- Auth PR checks run `48027249608` and Storefront performance regression run `48027249614`; both concluded `success` on this exact head.
- Auth PR checks jobs `verify`, `database-rbac` and `auth-e2e` all concluded `success`.
- The Primary Admin Reports and Settings E2E step passed, including all six report pages and CSV downloads, report filters, COD reconciliation navigation, Settings inventory and anonymous/customer access denial.
- The updated CSV assertions verified each export's filename and report-specific header; date columns were checked where present in that report's CSV schema.
- The full disposable local Supabase database/RLS suite, lint, typecheck, unit tests, build, customer/Admin browser journeys and storefront performance smoke all passed.
- No production database, hosted migration, deployment, DNS/hosting change or live customer data was accessed or changed.

## P8.2 closeout evidence (2026-12-08)

- PR #12: https://github.com/saifabedin66/Dairybuy1/pull/12 — open for the full P8 phase review; intermediate P8 work has not been merged to `main`.
- Exact reviewed PR head: `5aa0b3d9fb0da613f0aa6786f1da695cf9c90330`.
- GitHub Actions: Auth PR checks run `48020039994` and Storefront performance regression run `48020040041`; both concluded `success` on that exact head.
- Auth PR checks jobs `verify`, `database-rbac` and `auth-e2e` all concluded `success`.
- The 16 Node migration safety tests passed. CI also validated all 111 checked-in migration filenames and versions.
- Actionlint, workflow YAML validation, lint, typecheck, unit tests and production build passed.
- Disposable local Supabase schema lint/security advisors and database/RLS regression suite passed.
- Customer auth/checkout, mobile touch/navigation, COD lifecycle, Primary Admin mobile, catalogue/vendor/pricing, subscription checkout/lifecycle and Admin subscription delivery queue browser journeys passed.
- The 100-concurrent-connection storefront performance smoke benchmark passed.
- Production migration workflows were not dispatched. No hosted database reads/writes, migration repair, deployment, DNS/hosting change, scheduler invocation or live data mutation was performed by this task.
- `npm ci` reported two dependency audit findings (one low and one critical). Package names, dependency paths, exploitability and safe remediation are not yet established; detailed read-only dependency review is required in P8.5 before any package update.

### P8.2 implementation summary
- Added `scripts/verify-migration-manifest.mjs` to validate timestamped migration filenames, duplicate versions, exact remote prefixes and exact parity.
- Added `scripts/verify-migration-manifest.test.mjs` with manifest, alias/divergence, exact-parity, stale-count and confirmation-token regression coverage.
- First-install workflow is main-only, typed-confirmation gated, and refuses non-empty Production targets; post-apply verification uses exact manifest parity.
- Read-only Production parity audit uses the generated manifest and exact equality; it remains read-only.
- Pending Production apply requires a typed confirmation, an exact user-supplied pending version list, a non-empty existing migration ledger/schema, main branch and the protected Production environment.
- Legacy migration-history repair was replaced by a fail-closed refusal because its historical alias map is stale and requires a fresh exact schema/body audit.

## P8.1 baseline evidence (2026-12-08)

### Repository and CI baseline
- Repository: `saifabedin66/Dairybuy1`; default branch: `main`.
- Baseline commit: `1e39f0cde2eedf366d3b6783c2519ab86e5e9adc`.
- P7.3 PR #11 was squash-merged. Post-merge GitHub Actions runs for this exact main SHA:
  - Auth PR checks: run `48009086406`, conclusion `success`; jobs `verify`, `database-rbac`, `auth-e2e` all succeeded.
  - Production health verification: run `48009086385`, conclusion `success`.
- The auth E2E job used a disposable local Supabase stack, built and started the app, and passed customer auth/checkout, mobile touch/navigation, COD lifecycle, Primary Admin mobile workspace, catalogue/vendor/pricing, subscription checkout/lifecycle and subscription-delivery queue journeys.
- Existing Playwright projects configure Chromium only. The E2E inventory contains Admin P2 happy path, Admin P3 mobile smoke and Admin subscription-delivery journeys, but no dedicated Reports/Settings spec at baseline.
- Existing workflow set includes `auth-pr-checks.yml`, `storefront-performance.yml`, production health, production migration/apply/parity/reconciliation workflows and image optimization.
- Existing package scripts: `lint`, `typecheck`, `test`, `test:e2e`, `build`. Runtime engine is Node `22.x`.

### Migration workflow safety finding — P0 release blocker
- Repository currently contains **111** SQL migration files in `supabase/migrations`; latest is `20261208090000_p7_3_inventory_refunds_wallet_reporting.sql`.
- Multiple production workflows still hard-code historical counts and/or pending migration versions:
  - `production-db-migrations.yml`: expects 68 migration files and is a first-install workflow that refuses a non-empty database.
  - `production-incremental-db-migrations.yml`: expects 68 migration files for exact ledger parity.
  - `production-apply-pending-migrations.yml`: expects 69 local / 67 remote migrations and a fixed two-version pending tail; its input description says `APPLY-TWO-REVIEWED-MIGRATIONS` while its job condition checks `APPLY-ONE-PENDING-MIGRATION`.
  - `reconcile-production-migration-history.yml`: expects 68 migration files and contains fixed historical alias assumptions.
- These are stale relative to the current 111-file source chain. Do not dispatch them, bypass their guards, or attempt to repair hosted migration history as part of P8.2. Replace stale assumptions with generated, reviewable and fail-closed checks; validate only against disposable local data.
- The Hostinger production checklist contains an older 71-file / 70-production-ledger snapshot and explicitly warns that earlier hosted ledger comparisons did not prove schema parity. It must be treated as historical evidence, not a current migration authorization.

### Scope and invariants
- Single Primary/Super Admin identity; Recovery Admin remains a recovery contact only.
- COD-only; no Razorpay or online gateway.
- Preserve centrally managed dairy model, approved delivery/cancellation rules, pricing, immutable order snapshots, customer isolation and inventory rules.
- Never expose service-role credentials to browser code.
- P8 does not authorize production DB writes, production deployment, DNS/hosting changes, scheduler runs, customer data mutations or changes to live Supabase Auth/configuration.

## Acceptance criteria
- All P8 tasks have auditable repository changes and task-specific tests.
- Exact-head CI passes: lint, typecheck, unit, build, disposable database/RLS suites, Admin/customer E2E, mobile, accessibility and performance gates as applicable.
- Migration workflows are fail-closed and tested offline; no stale fixed-count guard remains.
- Release notes and runbook identify exact commit, ordered migrations, rollback/recovery preconditions and smoke checks.
- No production operation occurs until the owner separately approves the exact rollout plan.
