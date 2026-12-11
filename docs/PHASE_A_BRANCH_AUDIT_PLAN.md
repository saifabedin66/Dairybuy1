# Phase A — Complete repository branch and history audit

**Repository:** `saifabedin66/Dairybuy1`  
**Audit baseline:** `main` at `b053f718b07d867b1bf103beeb7dfa8690111b47` (2026-12-11)  
**Mode:** audit-first; no Production database, ledger, hosting, environment or deployment mutations.

## Goals

1. Account for every branch and its relationship to the baseline.
2. Determine whether closed/unmerged work is superseded, partially integrated, or still contains a required fix.
3. Identify unique commits that are not represented in `main`, without blindly merging old branch histories.
4. Convert verified defects into small, testable implementation batches.
5. Preserve business, security, migration and production-release invariants.

## Audit workstreams

### A1 — Branch inventory and ancestry

- Enumerate every branch, recording name, tip SHA, last commit date, author, ahead/behind status against `main`, and whether the branch has an associated PR.
- Classify each branch as: merged/integrated, open work, closed-unmerged, no-PR candidate, stale/superseded, or unable to verify.
- For branches without PRs, inspect unique commits and changed paths against the exact main baseline.
- Do not delete branches as part of this audit. Branch age alone is not evidence that work is obsolete.

### A2 — Pull request history

- Review every PR's final head SHA, merge state, merge commit, checks, changed files and review comments.
- Re-evaluate closed/unmerged PRs:
  - **#42 COD safe-update:** confirmed superseded. Its complete-function rewrite was deliberately closed because current `main` already contains the narrower forward-only fix in `20261209190000_p6_5_cod_checkout_temp_table_safe_update.sql`. Do not merge the old rewrite.
  - **#33 checkout auth return:** its intended behavior is represented in the current auth actions/pages, which use the shared `safeAuthRedirectPath` helper and preserve the callback destination. Verify the helper and both client forms/tests during the auth regression pass.
  - **#17 Admin control-plane audit:** confirmed stale; its baseline predates current `main`, and refreshed Admin/storefront integration audit PR #67 superseded it.
- Confirm whether each change was reimplemented, superseded, partially integrated or remains missing on main.
- For merged PRs, check whether later commits reverted or replaced important behavior.

### A3 — Database and migration integrity

- Reconcile the migration directory, manifest generator, release runbooks and workflow assumptions.
- Investigate duplicate/aliased timestamps, future-dated migration filenames, ordering and migration-validator behavior.
- Inspect grants, RLS policies, SECURITY DEFINER functions, search_path, RPC authorization, idempotency, immutable ledgers and concurrency tests.
- Compare Dev and Production only through approved read-only evidence. Do not apply migrations, alter schema, edit migration history or repair ledgers.

### A4 — Business-critical workflow correctness

- COD order creation, cancellation, delivery, collection, verification and handover.
- Physical stock receipts, adjustments, reservation and reconciliation.
- Subscription creation, delivery generation, pause/cancel, refund and wallet accounting.
- Vendor-change quote, customer approval, higher-price collection, lower-price Primary Admin approval and wallet credit.
- First-order 250 ml gift eligibility, cap, vendor matching, cancellation/reselection and customer privacy.
- Preserve finalized delivery windows: 08:00–11:00 and 17:00–21:00 Kolkata time.

### A5 — Storefront, Admin and integration

- Authentication, safe redirects, email confirmation and logout.
- Customer profile/address, cart, checkout and subscription flows.
- Admin identity, permissions, navigation, forms, feedback, responsive/touch behavior and unsupported controls.
- Realtime lifecycle, cache invalidation and customer/Admin read-model consistency.
- Metadata, sitemap, robots, manifest, favicon, accessibility and performance.

### A6 — Security and supply chain

- Search current and historical Git content for accidental secrets; do not print secret values.
- Review dependency advisories and lockfile drift.
- Add/validate Semgrep, Gitleaks, Trivy and OWASP ZAP only where they add coverage without duplicating existing controls.
- Use OWASP ASVS 5.0 as a requirements checklist; retain existing Vitest, Playwright, pgTAP and concurrency harnesses.

### A7 — CI, branch and release governance

- Verify required checks on the exact latest commit, not an earlier green SHA.
- Review workflow permissions, secret boundaries, concurrency, migration gates and manual-dispatch safeguards.
- Verify branch protection/rulesets and merge policy.
- Treat Hostinger repository linkage, deployed SHA, runtime, cron and public headers as unverified until read-only platform evidence confirms them.
- Keep Production deployment, environment edits, database migrations and ledger repairs outside this phase unless separately authorized.

## Implementation and acceptance loop

For each confirmed issue:

1. Write a scoped plan with affected files, business invariants, security boundary and regression tests.
2. Create an isolated branch from the latest `main`.
3. Implement only the approved scope; do not rewrite already-applied migrations.
4. Run lint, typecheck, unit tests, relevant pgTAP/RBAC/concurrency tests, E2E and production build as applicable.
5. Debug failures and rerun the full affected gate until green.
6. Review the complete diff for correctness, security, regression and scope creep.
7. Open a PR, verify exact-head required checks, merge only after review, then start the next batch.

## Initial evidence and caveats

- Initial inventory returned 119 branches and 81 PRs; 78 were reported merged, three closed unmerged, and 43 branch names had no matching PR in the retrieved history.
- These counts are an inventory snapshot, not a claim that every branch tip has already been compared. Branch-tip SHAs and unique-commit diffs must be collected before assigning final stale/superseded labels.
- Main CI and Production health verification were green at the baseline SHA.
- Live Supabase parity, Hostinger deployed SHA, backup restoration and real customer transaction behavior are not established by repository inspection alone.

## Stop conditions

Stop and report rather than guess if branch-tip metadata, exact source commit, required environment identity, migration application state, or a business rule cannot be verified. Never weaken RLS, service-role boundaries, audit immutability or production migration guards to make a check pass.
