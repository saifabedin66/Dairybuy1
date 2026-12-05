# Dairybuy Admin P0–P8 Execution Plan

Status: P0–P5 AUTHORIZED; P6–P8 ROADMAP ONLY
Long-term roadmap: P0 through P8, subject to phase-specific owner approval.
Currently authorized implementation scope: P0–P5. P6–P8 remain roadmap-only and each requires separate explicit owner approval.
Repository: saifabedin66/Dairybuy1
Production branch: main
Long-lived P5 closeout branch: feat/p5-closeout (created from merged main because the former pre-squash branch diverged)
Production domain: https://dairybuy.com
Admin route: /admin
Runtime: Next.js, Node.js 22.x, Supabase

## 1. Locked Git workflow

- Use `feat/p5-closeout` for the currently authorized P5 closeout. The former `feat/admin-p0-p8` branch diverged after PR #1 was squash-merged; do not force-reset or reuse that history.
- Do not create separate feature branches for individual phases.
- Commit each completed logical phase to the current authorized branch.
- After every phase, run and record relevant lint, typecheck, unit, database/RLS, integration and regression tests.
- Review the phase results with the project owner before moving to the next phase.
- Do not merge intermediate phase work into `main`.
- Do not deploy intermediate work to Hostinger or modify production deployment settings.
- PR #1 was explicitly squash-merged by the owner before P5 closeout. Keep P5 changes isolated in a new PR; do not merge that PR without a separate owner review and approval.
- Require all applicable CI checks to pass on the exact reviewed head SHA and review the complete diff and database migration plan.
- Any merge, hosted database migration or production deployment requires separate explicit owner approval at that time.
- Never claim a test, merge, migration or deployment succeeded without tool evidence.

## 2. Project-wide invariants

- Exactly one Primary/Super Admin login.
- Recovery Admin is a recovery contact only, not a second login or independently privileged account.
- The client sets their own password. Never create, request, store or expose the client's password.
- No separate staff roles in the Admin product at this stage.
- Notifications are explicitly out of scope for P0–P8.
- Preserve the centrally managed dairy model and all approved delivery, cancellation, subscription, pricing and inventory rules.
- Preserve customer isolation, transactional order creation, idempotency, immutable order price/address snapshots and signed payment verification.
- Never expose Supabase service-role credentials to browser code.
- Do not weaken RLS or use elevated service-role access as a shortcut around authorization.
- No production database, Auth configuration, DNS, hosting setting or deployment changes during branch development without explicit production-change approval.

## 3. Phase roadmap and exit criteria

**Scope control (2026-12-05):** P0–P4 implementation is complete. The owner explicitly authorized P5 Subscription Administration after the P4 closeout. P6–P8 remain roadmap-only and must not be implemented without separate explicit owner approval.

### P0 — Security and database readiness
- Reconcile migration files and migration ledgers across GitHub, Supabase Dev and Supabase Production.
- Resolve migration drift using reviewed, non-destructive reconciliation; do not blindly push migrations or rewrite history.
- Confirm the single primary Admin identity and role provisioning; recovery email must not become another login.
- Audit server-side authorization, role helpers, SECURITY DEFINER functions, grants, RLS policies and RPC boundaries.
- Classify RLS-enabled/no-policy tables and prove that intended RPC-only access is safe.
- Address leaked-password protection and define verified recovery/MFA procedure.
- Establish trustworthy audit logging for sensitive Admin mutations.
- Add regression tests for anonymous/customer/primary-admin access and privilege escalation.
Exit: migration state is understood and reproducible; one intended Admin is provisionable; security tests pass; no unexplained critical/high exposure remains; production changes are separately gated.

### P1 — Admin foundation
- Responsive Admin shell, layout, navigation and mobile interaction.
- Central server-only `requireAdmin` guard and consistent authorization pattern.
- Dashboard landing page and secure module boundaries.
Exit: anonymous and customer users are denied; only the approved Admin can access protected pages/actions/APIs; mobile navigation works.

### P2 — Catalogue, vendors and pricing
- Product/category/variant management, images, active/orderable states.
- Internal vendor and vendor-product mapping management.
- Current/scheduled vendor rates, effective dates and customer price preview.
- Preserve approved price formula, mixed-cart delivery fee rule and immutable order snapshots.
Exit: validated CRUD and pricing regression tests pass; customer catalogue remains correct.

### P3 — Orders and delivery operations
- Unified one-time order queue and customer/order detail.
- Delivery dispatch queue, assignment and operational status transitions.
- COD expected/collected/handover states remain distinct from delivery completion.
Exit: valid transitions, cancellation cutoffs, idempotency, audit history and customer isolation are tested.

### P4 — Inventory (AUTHORIZED 2026-12-04)
- Harden vendor receiving and immutable stock-ledger writes at the database boundary.
- Align subscription stock behaviour with the approved centrally supplied milk rule; milk must not consume physical inventory.
- Harden stock adjustments, including reserved-stock protection and idempotent replay.
- Add per-order reservation visibility for physical non-milk stock.
- Surface read-only stock and reservation reconciliation in the Primary Admin workspace.
- Preserve the storefront's approved availability presentation; never fabricate a physical receipt or silently rewrite stock.
Exit: all stock mutations use guarded transactional operations; physical stock is non-milk only; concurrent reservation, order lifecycle, and ledger reconciliation tests pass.

### P5 — Subscription administration
- 7-day/30-day plans, lifecycle, pause/resume/skip/cancel, future vendor changes.
- Unified subscription delivery calendar and dispatch integration.
- Preserve duplicate-prevention and delivery cutoff logic.
Exit: lifecycle and scheduler regressions pass; customer/admin isolation verified.

### P6 — Payments and refunds
- COD and online payment visibility and operational workflows.
- Verify signed webhooks and provider-side payment status; never allow manual fabrication of successful payment.
- Refund approval/processing with idempotency, amount limits, provider references and audit records.
Exit: payment/refund state machines and financial reconciliation tests pass.

### P7 — Reports and settings
- Sales, orders, subscriptions, product, delivery, COD, inventory and refund reporting.
- Admin settings with validation, authorization and audit trail.
Exit: report totals reconcile to source records; exports enforce Admin access; settings changes are audited.

### P8 — Final verification and release readiness
- Full Admin E2E, mobile, security, RLS, regression, accessibility and performance checks.
- Review migrations, secrets, dependency warnings and Hostinger deployment compatibility.
- Prepare final release notes and production runbook.
Exit: all phase gates pass, final PR CI is green, owner approves final squash merge and separately authorizes production rollout.

## 4. Phase execution protocol

For each phase:
1. Inspect current branch and relevant implementation.
2. Write a scoped implementation plan and list dependencies.
3. Implement only the approved phase scope.
4. Add/extend tests before declaring completion.
5. Run lint, typecheck, unit tests, relevant pgTAP/RLS tests, E2E and build as applicable.
6. Review security, regression and migration risks.
7. Commit the phase to the current authorized branch.
8. Report changed files, database objects, test evidence, known gaps and next phase prerequisites.
9. For a phase explicitly authorized as a multi-task sequence, execute its separately planned tasks one-by-one with a CI gate after each; report the phase result before advancing to the next phase.

## 5. Production release gate

No production deployment or migration is part of routine phase completion. The final release is a separate gated operation after P8:
- Verify exact reviewed commit and complete migration prefix.
- Take/confirm recovery backup and inspect migration dry-run.
- Apply only reviewed production migrations through the approved production workflow.
- Verify production Auth/Admin access and health endpoints.
- Deploy the final `main` commit to Hostinger.
- Verify homepage, health, catalogue, pricing, Admin access controls and critical workflows.


## P5 closeout status (2026-12-05)

- P5 implementation is complete and ready for owner review on `feat/p5-closeout`, created from squash-merged `main` commit `a19e61151e7f319e881c2724d3930c68353e0e35`.
- Exact reviewed head: `d4583b9f1c66a6175793283b15280ba0f5e65d88`. Auth CI run `47551190286` passed `database-rbac`, `verify`, and `auth-e2e`; performance run `47551190206` passed `load-smoke`.
- PR #2 remains open and unmerged pending owner review. It contains 9 changed files; branch is 15 commits ahead of `main`, 0 behind.
- Both completion and failure RPCs reject stale physical reservation movements on centrally supplied milk before inventory mutation; disposable database behavioral regression passes.
- No production deployment, hosted Supabase migration, scheduler configuration, or production setting was changed. The former `feat/admin-p0-p8` branch remains untouched.
- P6–P8 remain roadmap-only and require separate explicit owner authorization.
