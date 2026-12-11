# Dairybuy Spec-Driven Development Workflow

This repository follows a Spec-Driven Development workflow adapted from the official [GitHub Spec Kit](https://github.com/github/spec-kit). The goal is to make requirements, plans, implementation tasks, tests, and release decisions traceable. This is a project workflow contract, not a requirement to install or invoke the Spec Kit CLI for every small change.

## Required sequence

1. **Specify** — capture the problem, business outcome, users, scope, non-goals, acceptance criteria, and measurable success conditions.
2. **Clarify** — identify ambiguity, missing decisions, edge cases, and conflicting requirements before implementation. Do not ask the owner to repeat decisions already recorded in this repository.
3. **Plan** — audit the existing implementation first; document architecture, data/API contracts, security boundaries, operational impact, migration strategy, and test strategy.
4. **Task breakdown** — split the plan into small, ordered, independently verifiable tasks with explicit dependencies and completion criteria.
5. **Analyze** — cross-check specification, plan, tasks, existing code, business rules, security requirements, and tests. Resolve contradictions before coding.
6. **Implement** — work one approved task group at a time. Avoid unrelated refactors and do not silently expand scope.
7. **Verify** — run focused tests first, then relevant lint/typecheck/build/database/RLS/E2E/CI checks. Debug failures and rerun affected checks.
8. **Review** — inspect the exact PR head diff, security and data impact, migration behavior, workflow changes, and test coverage. A green older commit is not evidence for a newer head.
9. **Release** — squash merge only after the review and required checks pass. Verify post-merge CI and the actual deployment/health state. Stop at the agreed phase boundary.

## Dairybuy non-negotiable constraints

- Canonical repository: `saifabedin66/Dairybuy1`; production hosting: Hostinger; production database: Supabase Production.
- Audit first, plan second, implement third. One task/phase at a time.
- Preserve existing business rules and locked delivery windows: 08:00–11:00 and 17:00–21:00 Kolkata time; order/cancellation cutoffs: 07:00 and 16:00.
- Never rewrite, rename, reorder, or delete an applied migration. New migrations must append after the latest migration in the target base branch.
- Never run a Production migration, migration-ledger repair, financial-ledger repair, or other irreversible Production database write without separate explicit owner approval.
- Treat a merge to `main` as a Hostinger production deployment trigger. Verify deployment after merge; do not claim a deployment succeeded from a merge event alone.
- Do not weaken RLS, grants, service-role boundaries, SECURITY DEFINER checks, audit immutability, idempotency, or concurrency protections to make tests pass.
- Keep secrets out of source, logs, health responses, artifacts, and chat output.
- Do not hardcode vendor prices, delivery policy, credentials, or environment-specific secrets.
- Prefer additive, reversible, narrowly scoped changes. No unrelated refactors.
- Use Node.js 22 as required by the project.

## Phase completion report

For each task, report: scope completed, files changed, tests/checks with exact result, review findings and fixes, merge commit/PR link, post-merge deployment evidence, unresolved risks, and the next planned task. Do not start the next phase until the owner authorizes it.

## When to use a full specification

Use a dedicated feature specification and plan for new business capabilities, cross-cutting changes, schema/API changes, security-sensitive work, multi-step workflows, or work spanning multiple modules. For small isolated bug fixes, record a concise problem statement, expected behavior, regression test, and verification plan; retain the same audit → implement → verify → review sequence.

## Reference

The workflow is inspired by the official GitHub Spec Kit artifacts and concepts: constitution, specify, clarify, plan, tasks, analyze, implement, and task/phase verification. See [GitHub Spec Kit](https://github.com/github/spec-kit) for upstream guidance and templates.
