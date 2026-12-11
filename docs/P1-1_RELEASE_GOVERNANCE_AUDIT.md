# P1-1 Release Governance Audit

**Audit baseline:** `main` at `80f1c578ad4bd7b5b0b5b7b2887530c75ebbf580`  
**Scope:** P1-1 non-branch-protection release governance  
**Status:** CI reliability change merged; documentation under review; repository merge-method restriction remains an owner-side settings action.

## 1. Scope and exclusions

P1-1 covers reliable pull-request validation, documented release governance, and squash-only merge-method policy.

The following are explicitly outside this work and remain unchanged:
- Branch protection and ruleset configuration.
- Force-push and branch-deletion restrictions.
- Administrator bypass policy.

No claim is made that the core CI checks are enforced as merge blockers or required status checks. Branch protection was intentionally excluded.

## 2. CI reliability — completed in PR #86

PR [#86](https://github.com/saifabedin66/Dairybuy1/pull/86) was squash-merged to `main` as `80f1c578ad4bd7b5b0b5b7b2887530c75ebbf580`.

The change to `.github/workflows/auth-pr-checks.yml`:
- Removed pull-request path filters so the core validation workflow is not skipped for documentation-only or otherwise path-excluded pull requests.
- Removed actor-based skips that excluded bot-authored pull requests from the core jobs.
- Preserved read-only workflow permissions, Node.js 22, and the existing validation jobs.

The PR-head checks reported successful for:
- `verify`
- `database-rbac`
- `auth-e2e`

## 3. Check classification

| Workflow/check | Purpose | Governance treatment |
| --- | --- | --- |
| `verify` | Lint, type checks, unit tests, build and workflow validation | Core PR validation |
| `database-rbac` | Local disposable Supabase database/RLS/RBAC regression tests | Core PR validation |
| `auth-e2e` | Authentication and application end-to-end regression tests | Core PR validation |
| `load-smoke` / storefront performance workflow | Targeted storefront/performance regression coverage | Separate, scoped PR workflow; not part of the three core jobs |
| `production-health-verification` | Read-only checks against the deployed production site | Post-deployment/manual health verification; not a PR check |

The production health workflow is deliberately not a PR validation job. Its existing main-push path filters and manual dispatch behavior remain unchanged.

## 4. Post-merge verification record

For the main commit `80f1c578ad4bd7b5b0b5b7b2887530c75ebbf580`, workflow run [#48897099842](https://github.com/saifabedin66/Dairybuy1/actions/runs/48897099842) was inspected during this audit:
- `verify`: completed successfully.
- `database-rbac`: completed successfully.
- `auth-e2e`: still in progress at the time of this audit.

Therefore, the post-merge core CI gate is **not recorded as fully closed in this document** until the `auth-e2e` job is confirmed completed successfully.

PR #86 changed only the PR workflow file. The production-health workflow was not triggered by that change. No Hostinger deployment or live production health result is asserted here.

## 5. Repository merge-method settings

The repository settings snapshot observed during the audit was:
- Squash merging: enabled.
- Merge commits: enabled.
- Rebase merging: enabled.
- Auto-merge: disabled.

This is not a squash-only configuration. The target policy is:
- Keep **Allow squash merging** enabled.
- Disable **Allow merge commits**.
- Disable **Allow rebase merging**.

The connected GitHub capability available during this audit supports repository reads and pull-request/file operations but does not expose a repository merge-method settings write. An owner must apply the three settings above in **Repository → Settings → General → Pull Requests**. This audit does not claim that the setting change has been made or verified.

The separate **Automatically delete head branches** setting was not part of this scope and is left unchanged.

## 6. Release procedure

For each future change:
1. Follow `docs/SPEC_KIT_DEVELOPMENT_WORKFLOW.md`: specify, clarify, audit/plan, task, analyze, implement one approved group, verify, review the exact PR head, and close the phase.
2. Wait for the applicable core PR checks and any scoped checks to complete successfully.
3. Review the exact PR-head diff for scope, security, database/RLS, migration, test, and workflow regressions.
4. Merge using **squash** only after the review and checks are complete.
5. Verify post-merge CI on the resulting `main` SHA.
6. Verify production deployment and production health separately where applicable. Do not infer a production deployment from a successful PR merge or CI run.

## 7. Safety boundaries

This P1-1 work does not authorize production database migrations, ledger repairs, RLS/grant changes, service-role boundary changes, or business-rule changes. Those require their own audit and explicit authorization.

The established Dairybuy delivery windows and cutoffs remain immutable project constraints; this governance work does not alter them.
