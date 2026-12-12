# P1-1 Release Governance Audit

**Audit baseline:** `main` at `80f1c578ad4bd7b5b0b5b7b2887530c75ebbf580`  
**Latest governance documentation commit:** PR #87, `62a770bbb377602f7c534f369414bbfc365d4531`  
**Scope:** P1-1 non-branch-protection release governance  
**Status:** Core CI reliability and governance documentation merged; squash-only settings confirmed by owner-provided GitHub settings screenshot.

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

For the main commit `80f1c578ad4bd7b5b0b5b7b2887530c75ebbf580`, workflow run [#48897099842](https://github.com/saifabedin66/Dairybuy1/actions/runs/48897099842) completed successfully:
- `verify`: success.
- `database-rbac`: success.
- `auth-e2e`: success.

PR #87 also completed all three core PR checks successfully before merge.

PR #86 changed only the PR workflow file. The production-health workflow was not triggered by that change. No Hostinger deployment or live production health result is asserted here.

## 5. Repository merge-method settings

The owner-provided GitHub **Settings → General → Pull Requests** screenshot confirms the intended squash-only configuration:
- **Allow squash merging:** enabled.
- **Allow merge commits:** disabled.
- **Allow rebase merging:** disabled.
- **Allow auto-merge:** disabled.
- **Automatically delete head branches:** disabled (left unchanged and outside this scope).

This screenshot is the evidence for the current setting state. The connected GitHub repository listing does not expose the merge-method values, so no independent API readback is claimed.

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
