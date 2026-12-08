# Dairybuy — P8 Release Runbook

**Status:** Prepared; NOT a production authorization  
**Repository under review:** saifabedin66/Dairybuy1  
**Release PR:** https://github.com/saifabedin66/Dairybuy1/pull/12  
**Target branch:** main  
**Production domain:** dairybuy.com  
**Production database:** Supabase Production (read-only during this P8 phase)

## 1. Release blockers and owner decisions

Do not merge or deploy until all of these are explicitly cleared:

1. **Hostinger Git source mismatch.** The current Hostinger automatic deployment is connected to aryankhanstudent19-a11y/Dairybuy1 on main, while P8 PR #12 is in saifabedin66/Dairybuy1. The owner must decide which repository is canonical for production and deliberately reconcile the Git integration. Do not silently change Hostinger's repository connection.
2. **Deployed dependency findings.** Hostinger's periodic scan of the deployed build reports cross-spawn 7.0.6 (critical), js-yaml 4.3.2 (high), flatted 3.4.4 (high) and minimatch 11.0.9 (low). The current P8 branch updates cross-spawn to 7.1.1 and minimatch to 11.0.10; js-yaml/flatted findings still need explicit source/deployed-lockfile triage. The Hostinger scanner says the findings are not auto-patchable and its data can lag.
3. **Runtime observations.** Recent Hostinger logs include Next.js redirect-response fetch failures and COD order rejections for insufficient stock on sweet-firni-1pc. Triage the redirect-fetch issue and verify the affected variant's intended stock/availability before a customer-facing release.
4. **Exact-head CI.** All required workflows must conclude success on the final PR head after the last code change. A green earlier commit is not sufficient.
5. **Migration parity.** Production migration history/schema parity is not established by local CI. Run the read-only Production parity audit separately after owner approval and inspect its exact result. Do not repair history or apply migrations as part of this runbook.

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

Product/business invariants remain unchanged: centrally managed dairy inventory, one Primary Admin, COD-only checkout, no Razorpay, customer isolation, authoritative server-side pricing and existing delivery/cancellation policy.

## 3. Migration manifest and database gate

The reviewed branch contains **111** timestamped SQL migration files. Latest migration:
- 20261208090000_p7_3_inventory_refunds_wallet_reporting.sql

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
2. Confirm final PR #12 head SHA and exact green Auth PR checks, database/RBAC, auth E2E and Storefront performance checks.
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
