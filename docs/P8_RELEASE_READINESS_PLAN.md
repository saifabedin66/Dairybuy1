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
5. **P8.5 — Security/RLS and regression** (COMPLETE)
   - Disposable local schema lint passed; Supabase security advisor reported no issues.
   - Database/RBAC regression job passed, including Primary Admin boundary, customer isolation, sensitive grants, SECURITY DEFINER and audit immutability coverage.
   - Added server-only guards to the service-role client and storefront server loader, plus a static regression test. SUPABASE_SERVICE_ROLE_KEY remains server-side; no secret values were read or logged.
   - Full npm audit initially found two transitive dev-tool advisories: cross-spawn critical and minimatch low. Production-only audit reported zero vulnerabilities. PR lockfile now pins patched cross-spawn@7.1.1 and minimatch@11.0.10; npm ci passed after the lockfile update.
   - Hostinger's periodic scanner also reported additional dev-tool findings on the older deployed artifact (js-yaml and flatted); those findings are recorded under P8.6 for source/deployed-artifact reconciliation and must not be silently treated as cleared by the repository npm audit.
6. **P8.6 — Performance and deployment compatibility** (COMPATIBILITY VERIFIED; DEPLOYMENT SOURCE BLOCKER FOUND)
   - Storefront performance regression workflow passed on the reviewed branch commits.
   - Read-only Hostinger inspection confirms Node 22, Next.js app type, npm, build script and .next output are configured; environment variable names are present with values masked.
   - Hostinger's automatic deployment is currently connected to aryankhanstudent19-a11y/Dairybuy1 main, while this P8 PR is in saifabedin66/Dairybuy1. Merging PR #12 in the latter repository will not update the currently connected Hostinger source unless that integration is deliberately reconciled.
   - Hostinger's current deployed build is from 2026-12-03 at commit 331146d4a4e48585a1b8878b5740ae0f64e4d088; runtime logs contain repeated outbound redirect-fetch failures and COD stock rejections for sweet-firni-1pc. These are production observations only; no live data or settings were changed.
   - Hostinger's periodic scan reports cross-spawn@7.0.6 (critical), js-yaml@4.3.2 (high), flatted@3.4.4 (high) and minimatch@11.0.9 (low) on the deployed artifact. The scanner says these are not auto-patchable and may lag; source/deployed lockfile reconciliation remains a release task.
7. **P8.7 — Release documentation and final gate** (DOCUMENTATION COMPLETE; PRODUCTION RELEASE GATES STILL OPEN)
   - Produce exact release notes, ordered migration manifest, rollback/recovery checklist, deployment-source reconciliation steps, health checks and post-release smoke plan.
   - Final P8 PR must have green exact-head CI and complete diff/security review. Merge requires owner approval; production rollout still requires separate explicit approval.


## P8 final exact-head verification (2026-12-08)

- Final reviewed PR head at the time of verification: 005109680046105ff40e7019fb2050bc34e81106.
- Auth PR checks run 48049007308 and Storefront performance regression run 48049007403 both concluded success on that exact head.
- Auth jobs verify, database-rbac and auth-e2e all concluded success. Storefront performance job load-smoke concluded success.
- The verify job passed locked dependency installation, full and production npm audit (0 vulnerabilities in both scopes), all 4 server-only boundary tests, CI helper shell checks, migration-manifest tests, exact migration-chain validation, actionlint, workflow YAML validation, lint, TypeScript checks, unit tests and production build.
- The database-rbac job completed all 80 workflow steps successfully. Public schema lint reported no schema errors; Supabase security advisors reported no issues; all RBAC, RLS/customer isolation, sensitive grants, SECURITY DEFINER and append-only audit regression suites passed.
- The auth-e2e job passed customer auth/checkout, mobile navigation, customer COD and Primary Admin cash lifecycle, Admin P3 mobile, catalogue/vendor/pricing, Reports/Settings and CSV exports, all 3 P8 mobile/accessibility tests, subscription checkout/lifecycle and Primary Admin subscription delivery queue journeys.
- The performance workflow passed the 100-concurrent-connection storefront smoke benchmark.
- PR #12 remains open and unmerged. No Production migration, live data mutation, Hostinger build/restart/deployment, environment replacement, Git integration change or DNS update was performed.
- P8 implementation and CI acceptance are complete. Production release readiness is **not yet cleared**: the Hostinger Git source mismatch, deployed-artifact dependency scan findings, runtime log observations and unverified Production migration parity remain explicit release blockers in P8_RELEASE_RUNBOOK.md.

## P8.5–P8.6 audit evidence (2026-12-08)

### Repository security and dependency review
- Added server-only as a locked production marker dependency and imported it from src/lib/supabase/admin.ts and src/lib/services/storefront-server.ts.
- Added scripts/verify-server-only-boundaries.test.mjs to assert both privileged modules remain server-only and the service-role key is not read from a public-prefixed variable.
- The static boundary test passed in CI; locked dependency installation also passed after the transitive lockfile update.
- The full npm audit before remediation identified cross-spawn@7.0.6 (critical; Windows command-injection advisories) and minimatch@11.0.9 (low; matcher-cache poisoning advisory), both transitive development dependencies. npm audit --omit=dev reported zero production dependency vulnerabilities.
- Updated the lockfile to cross-spawn@7.1.1 and minimatch@11.0.10; a subsequent npm ci succeeded. Final exact-head audit on 2026-12-08 reported zero vulnerabilities across all dependencies and zero across production dependencies.
- Disposable local supabase db lint --schema public --fail-on error reported no schema errors. supabase db advisors --type security --fail-on error reported no issues.
- Database/RBAC job passed on the P8 security audit run, including the 16-check customer/Admin boundary test and 52-check single Primary Admin security boundary test, followed by the full RLS/security regression sequence.
- No Production database or live secrets were queried or changed.

### Hostinger deployment compatibility and live-source reconciliation
- Hostinger read-only website listing identifies dairybuy.com as an enabled Node.js website.
- Stored build settings: Node.js 22, Next.js app, npm, build script build, output directory .next, Node runtime; latest recorded build state was completed.
- Masked environment-variable inventory confirms configured key names including NEXT_PUBLIC_SITE_URL, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and CRON_SECRET. Values were not retrieved.
- Hostinger Git auto-deployment is enabled for aryankhanstudent19-a11y/Dairybuy1 on main, latest recorded commit 331146d4a4e48585a1b8878b5740ae0f64e4d088. P8 PR #12 belongs to saifabedin66/Dairybuy1; the source mismatch is a release blocker until the intended repository connection is confirmed and deliberately reconciled.
- Hostinger's latest deployment timestamp is 2026-12-03. Its periodic dependency scan reports deployed-artifact findings for cross-spawn@7.0.6, js-yaml@4.3.2, flatted@3.4.4 and minimatch@11.0.9. The scanner marks these as not auto-patchable and warns that scan data can lag. The current branch fixes the npm-audit findings for cross-spawn and minimatch; js-yaml/flatted still require explicit source/deployed-artifact triage before declaring the deployed build clean.
- Runtime logs (read-only, last 24h) include repeated Next.js redirect-response fetch failed messages and COD order rejections due to insufficient stock for sweet-firni-1pc. These observations need a targeted live smoke/ops review; they were not changed in this phase.
- No Hostinger build, restart, environment update, deployment, repository integration change, DNS edit, production migration, scheduler call or live inventory/order mutation was performed.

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
