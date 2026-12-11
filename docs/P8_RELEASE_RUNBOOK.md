# Dairybuy — P8 Release Runbook (Historical Snapshot)

**Status:** Historical snapshot from 2026-12-08; NOT a current release authorization  
**Repository under review:** saifabedin66/Dairybuy1  
**Release PR:** https://github.com/saifabedin66/Dairybuy1/pull/50 (customer-correctness branch; supersedes original P8 PR #12)  
**Target branch:** main  
**Production domain:** dairybuy.com  
**Production database:** Supabase Production (read-only during this P8 phase)

> **Historical-document warning:** This runbook records the P8 review state as inspected on 2026-12-08. It is retained for audit history, not as a live deployment checklist. Its 134-migration count, old P8 branch/PR references, Hostinger Git-source observation, dependency scan and runtime log findings are historical and must not be assumed to describe current `main`, current Production, or the current Hostinger deployment. Generate the migration manifest from the exact reviewed `main` commit and obtain fresh read-only Supabase/Hostinger evidence before any release decision. Do not use this document to authorize a Production migration, ledger repair, environment change or deployment.

## 1. Release blockers and owner decisions

Do not merge or deploy until all of these are explicitly cleared:

1. **Hostinger Git source mismatch (2026-12-08 observation).** At the time of this snapshot, the Hostinger automatic deployment was reported as connected to aryankhanstudent19-a11y/Dairybuy1 on main, while P8 PR #12 was in saifabedin66/Dairybuy1. This is not a verified current connection state. Recheck the current Hostinger Git integration read-only before relying on it; do not silently change the repository connection.
2. **Deployed dependency findings (historical scan).** The 2026-12-08 Hostinger scan reported cross-spawn 7.0.6 (critical), js-yaml 4.3.2 (high), flatted 3.4.4 (high) and minimatch 11.0.9 (low). The P8 branch under review at that time updated cross-spawn and minimatch; this does not establish current deployed dependency status. Re-scan the exact current lockfile and deployed build before making a present-day risk decision.
3. **Runtime observations (historical logs).** Logs inspected for this 2026-12-08 snapshot included Next.js redirect-response fetch failures and COD order rejections for sweet-firni-1pc. These are historical observations; check current logs and the current variant's intended stock/availability before a customer-facing release.
4. **Exact-head CI.** All required workflows must conclude success on the final PR head after the last code change. A green earlier commit is not sufficient.
5. **Migration parity (not revalidated by this snapshot).** Local CI does not establish current Production migration history/schema parity. Obtain fresh read-only evidence for the exact current `main` migration manifest and the intended Production project before a release decision. Do not repair history or apply migrations as part of this runbook.

## 2. Release contents

P8 changes include:
- Primary Admin Reports and Settings browser coverage, including report filters, six CSV exports and access-denial checks.
- Mobile/accessibility E2E coverage for customer login and Primary Admin phone/tablet routes.
- Accessible Admin navigation labels, minimum 44px mobile touch targets and visible keyboard focus.
- Fail-closed migration manifest verification and safer Production migration workflow guards.
- Server-only boundaries for the Supabase service-role client and storefront server loader.
- Static server-only boundary regression test.
- Transitive dev-tool dependency remediation: cross-spawn 7.1.1 and minimatch 11.0.10.
- Dependency audit reporting and exact-head CI evidence.

The customer-correctness branch (PR #50) additionally includes:
- Customer history/FAQ/footer correctness and auth-return E2E coverage.
- Product SSR metadata/404 handling, dynamic product sitemap, hardened robots, manifest/icon and env-driven site origin.
- Immediate storefront cache invalidation from Admin catalogue/pricing/inventory mutations via Next 16 `updateTag`.
- Database integrity hardening migrations (`20261211090000`–`20261211140000`) with dedicated pgTAP regressions: explicit RLS on five cash tables, wallet-ledger immutability, discount final-state enforcement, payment gateway/method consistency, cancelled first-order reselection, and fail-loud Primary Admin bootstrap.
- Subscription correctness migration (`20261215090000`): pause/failure refund semantics, cancellation sweep, terminal-delivery completion counting and package-collection exclusion of cancelled/failed orders, with dedicated pgTAP regressions.
- Deferred hardening closeout (`20261215100000`): revokes the stale authenticated `UPDATE` grant on `public.orders`; D5 duplicate/double-timestamp filenames are documented-only. The DB-hardening workflow also runs a two-connection refund request/approval concurrency harness (S6/W3).
- Admin dashboard "Today at a glance" KPIs from existing Primary-Admin reporting RPCs.

Product/business invariants remain unchanged: centrally managed dairy inventory, one Primary Admin, COD-only checkout, no Razorpay, customer isolation, authoritative server-side pricing and existing delivery/cancellation policy.

## 3. Migration manifest and database gate

The P8 branch reviewed for this historical snapshot contained **134** timestamped SQL migration files (including merged P8.2 PR #49 on `main`). This is not the current migration count. Generate the authoritative count and ordered manifest from the exact reviewed commit. Historical latest migration at that time:
- 20261215100000_d6_revoke_stale_orders_update_grant.sql

The manifest validator confirms all versions are unique and ordered. The last migration bundle added:
- `20261211090000`–`20261211140000` (Batch 4 database integrity hardening)
- `20261215090000` (Batch 5 subscription correctness)
- `20261215100000` (D6 stale orders UPDATE grant revoke)

Batch 4/5 regressions run in the dedicated `DB hardening regressions` workflow (`.github/workflows/batch4-db-hardening.yml`) against a disposable local stack, separate from the shared P8.2 files. Re-run the count/latest check on the exact reviewed commit rather than relying on this paragraph.

Generate the authoritative ordered manifest from the exact reviewed commit:

```bash
node scripts/verify-migration-manifest.mjs --manifest-output /tmp/dairybuy-migration-manifest.txt
```

The script validates migration filenames/versions and duplicate version safety. For a read-only remote comparison, first obtain the exact remote ledger into a protected temporary file using the approved read-only database connection, then run:

```bash
node scripts/verify-migration-manifest.mjs --remote-file /tmp/dairybuy-production-migrations.txt
```

For a release gate requiring exact parity after an approved migration rollout:

```bash
node scripts/verify-migration-manifest.mjs --remote-file /tmp/dairybuy-production-migrations.txt --require-exact
```

Never:
- Guess or hard-code a historical migration count.
- Treat a successful application build as proof of Production schema parity.
- Use the first-install workflow against a non-empty database.
- Dispatch pending/first-install/reconciliation workflows without a separate explicit approval and their exact typed confirmation inputs.
- Bypass a fail-closed migration check or repair migration history from assumptions.

## 4. Hostinger deployment configuration

Read-only inspection on 2026-12-08 found the current Hostinger website configured as:
- Node.js 22
- Next.js app
- npm package manager
- Build script: build (package script runs NODE_ENV=production next build --webpack)
- Output directory: .next
- Runtime: Node
- Start script in package.json: NODE_ENV=production next start -H 0.0.0.0
- Root directory: Hostinger's website root (stored as default/null)
- Current recorded build: completed, from 2026-12-03

This matches the repository's Node 22 engine and standard Next.js Node server assumption. Do not enable Next.js standalone output unless Hostinger's start command and static/public asset handling are deliberately changed together.

Hostinger environment-variable key names were inspected with values masked. Required names include:
- NEXT_PUBLIC_SITE_URL
- NEXT_PUBLIC_SUPABASE_URL
- NEXT_PUBLIC_SUPABASE_ANON_KEY and/or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
- SUPABASE_URL
- SUPABASE_SERVICE_ROLE_KEY
- CRON_SECRET

Before deployment, compare the complete desired key set with the project's protected environment source. The Hostinger replace-environment endpoint is a full replacement: omitting a key deletes it. Never copy masked values, never paste secrets into GitHub issues/PRs/logs, and never send the service-role key to client-side code. Changing environment variables alone may not update Next.js build-time public variables; a fresh build is required when build-time values change.

## 5. Approved rollout sequence (future; separate owner authorization required)

1. Confirm canonical Git repository and correct Hostinger Git integration. Preserve the current deployment as rollback reference.
2. Confirm final PR #50 head SHA and exact green Auth PR checks, database/RBAC, DB hardening regressions, auth E2E, load smoke and Storefront performance checks.
3. Review full PR diff, dependency scan, migration manifest, runbook, and any outstanding advisories.
4. Take/verify a restorable Production database backup and record the recovery owner and restore procedure.
5. Run the read-only Production migration parity audit; inspect exact pending versions and schema state.
6. If migrations are pending, prepare a separate owner-approved migration change and dispatch only the appropriate protected workflow with exact version confirmation. Do not combine first-install and incremental migration paths.
7. Merge the reviewed PR only after owner approval and all release blockers are cleared.
8. Deploy from the agreed canonical repository using Hostinger's Node 22 / Next.js / npm settings. Verify the build's source commit before exposing it to customers.
9. Keep the previous successful Hostinger build available as the rollback target. Do not change DNS unless separately approved.
10. Execute post-deployment smoke checks below and monitor runtime logs.

## 6. Rollback and recovery

- **Application-only regression:** stop further rollout; use Hostinger's deployment history to restore the previous known-good build/commit, then restart only if the hosting platform requires it. Confirm the rollback source commit and runtime settings.
- **Database migration regression:** application rollback does not reverse database changes. Use a reviewed forward-fix or the separately approved database restore/recovery plan. Never delete migration ledger rows or hand-edit schema_migrations to make CI green.
- **Environment regression:** restore the full previously recorded environment key/value set from the protected secret source. Hostinger returns masked values only; those cannot be used to reconstruct a previous configuration.
- **Inventory/order issue:** stop affected customer ordering only through an owner-approved operational action; preserve order and inventory audit trails. Do not manually mutate stock or order rows as a shortcut.
- Record incident time, source commit, build ID, migration versions, symptoms, action owner and verification evidence.

## 7. Post-deployment smoke checklist

- [ ] Homepage and public catalogue load; product names, variants and authoritative prices are present.
- [ ] Customer login/logout and account pages work.
- [ ] Cart validates current stock and server-authoritative pricing.
- [ ] COD checkout succeeds for an in-stock test case; out-of-stock variants fail with a clear customer-facing message.
- [ ] Delivery slots, cutoffs and cancellation rules match the approved policy.
- [ ] Customer order history and cancellation remain customer-scoped.
- [ ] Primary Admin login and mobile navigation work.
- [ ] Admin orders, COD reconciliation, inventory, reports, CSV exports, refunds/wallet and Settings inventory load.
- [ ] CSV exports use correct date filters and do not expose customer secrets or cross-customer data.
- [ ] Subscription delivery queue and existing lifecycle checks remain healthy.
- [ ] Pausing a subscription does not create a refundable skipped day; resume extends the plan without a double benefit.
- [ ] Cancelling a subscription refunds only past failed/undelivered days and does not refund paused days.
- [ ] Prepaid package collection is refused for cancelled/failed/empty order sets.
- [ ] Admin dashboard "Today at a glance" KPIs match the date-filtered Reports totals for the Kolkata business date.
- [ ] No service-role key appears in browser bundles, page source, client requests or logs.
- [ ] Runtime logs contain no new unhandled redirect/network failures or unexpected RPC/database errors.
- [ ] Read-only migration parity report matches the approved migration state.

## 8. Approval boundary

This document is a release procedure, not authorization to perform it. P8 implementation approval does not authorize:
- Production database migration or history repair.
- Production data writes or customer/inventory/order mutation.
- Hostinger deployment/build/restart or environment-variable replacement.
- Hostinger Git integration or DNS changes.
- Scheduler invocation or live COD/order tests.

Obtain separate explicit owner approval for the exact commit, repository source, migration versions, deployment window and rollback plan before any such action.
