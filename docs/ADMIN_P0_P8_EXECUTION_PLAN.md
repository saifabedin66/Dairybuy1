# Dairybuy Admin P0–P8 Execution Plan

Status: P0–P8 implementation complete and merged to `main`; Production release remains separately gated.
Long-term roadmap: future work requires phase-specific owner approval.
Historical implementation authorization: P0–P8 was explicitly authorized, with P8 approval received 2026-12-08. This historical authorization is not standing approval for new implementation or Production changes.
Current implementation scope: no additional P0–P8 implementation is authorized by this document. Production migration, ledger repair, environment changes and deployment remain separately gated.

**Current status verified 2026-12-12:** P6 PR #3 merged 2026-12-07; P7 reporting/settings work merged; P8 release-readiness PR #50 merged 2026-12-10; Admin/storefront integration audit PR #67 merged 2026-12-10; first-order gift PR #74 merged 2026-12-10; complimentary-milk privacy PR #81 merged 2026-12-11. These merges do not prove that the current Hostinger deployment or hosted Supabase schema is in parity with `main`.

> The detailed phase plans and dated closeout notes below are retained as implementation history. Where a historical status statement conflicts with the current-status block above, the current-status block is authoritative.
Repository: saifabedin66/Dairybuy1
Production branch: main
Historical P5 closeout branch: `feat/p5-closeout` (used for implementation; P6 is now merged)
Production domain: https://dairybuy.com
Admin route: /admin
Runtime: Next.js, Node.js 22.x, Supabase

## 1. Locked Git workflow

- P6 PR #3 (`feat/p5-closeout`) merged into `main` on 2026-12-07 at `525573a2520bb1925c3eb1c8bb0af4f5cc27844c`.
- P7.1–P7.6 implementation is complete and merged. Expanded P7.3 reporting was squash-merged via PR #11 as `1e39f0cde2eedf366d3b6783c2519ab86e5e9adc` on 2026-12-08.
- The former `feat/admin-p0-p8` branch diverged after PR #1 was squash-merged; do not force-reset or reuse that history.
- Commit each completed logical phase to the current authorized branch.
- P7.1–P7.6 are merged to `main`; PR #11 completed the expanded P7.3 reporting scope. Post-merge `main` checks for commit `1e39f0cde2eedf366d3b6783c2519ab86e5e9adc` passed `Auth PR checks` and `Production health verification`.
- After every phase, run and record relevant lint, typecheck, unit, database/RLS, integration and regression tests.
- Review the phase results with the project owner before moving to the next phase.
- Merge each completed phase through a reviewed PR after exact-head required checks pass; do not deploy intermediate work.
- Do not deploy intermediate work to Hostinger or modify production deployment settings.
- PR #1, PR #2 and PR #3 were merged and closed. P5 and P6 are complete; do not treat the historical `feat/p5-closeout` branch as pending work.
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

**Scope control (updated 2026-12-12):** P0–P8 implementation is complete and merged. P8 PR #50 was merged on 2026-12-10. Production migration, ledger repair, production deployment, DNS/hosting changes and live data changes remain separately gated.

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

### P6 — Payments and refunds (OWNER SCOPE: COD ONLY; NO RAZORPAY)
- P6.1: Primary Admin-only, idempotent COD collection from the authoritative order total; preserve collection verification and audit history.
- P6.3: Primary Admin COD closeout by Kolkata business date, service area and delivery slot; distinguish expected, recorded, verified and unrecorded cash.
- P6.4: New subscriptions use one full-package COD receivable collected at the first actual delivery. Freeze deterministic integer-paise day allocations; later deliveries create no separate payment receivables.
- P6.4: Customer may request full/partial wallet refund for eligible undelivered cancelled days; Primary Admin approval atomically credits the non-withdrawable wallet.
- P6.4: Wallet credits can be applied at future one-time COD checkout; cancellation before delivery restores the wallet debit. Later prepaid subscription delivery generation is blocked until first-package cash is recorded.
- Preserve legacy subscriptions on `legacy_per_delivery`; never silently convert historical/active legacy records.
- No cash/bank/UPI refund payout, Razorpay, online gateway, provider webhook, SDK or provider refund integration in P6.
Exit: COD collection/closeout, package settlement, allocation, cancellation, refund approval, wallet redemption/reversal, RLS, idempotency and reconciliation tests pass; no production migration/deployment is implied.

### P7 — Reports and settings
- Sales, orders, subscriptions, product, delivery, COD, inventory and refund reporting.
- Admin settings with validation, authorization and audit trail.
Exit: report totals reconcile to source records; exports enforce Admin access; settings changes are audited.

### P8 — Final verification and release readiness (OWNER APPROVED 2026-12-08)
- Full Admin E2E, mobile, security, RLS, regression, accessibility and performance checks.
- Review migration-chain safety, production workflow guards, secret exposure/configuration boundaries, dependency warnings and Hostinger deployment compatibility.
- Prepare final release notes and production runbook.
Exit (completed): P8 implementation and release-readiness work was merged through PR #50 on 2026-12-10. This does not authorize Production rollout; that remains a separate, explicit release decision after fresh parity, backup, deployment-source and smoke-test evidence.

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


## P5 closeout status (2026-12-06)

- P5 implementation is complete, merged and closed. PR #2 (`feat/p5-closeout`) was squash-merged into `main` as `4d8b852fe7328251572928f82c554b7bda01bf5d`.
- Pre-merge exact-head CI passed all checks. Post-merge `main` CI run `47554247077` passed `database-rbac`, `verify`, and `auth-e2e`; production health run `47554247104` passed.
- PR #2 is merged and closed; PR #1 is also merged and closed. P0–P5 are now on `main`.
- Both completion and failure RPCs reject stale physical reservation movements on centrally supplied milk before inventory mutation; disposable database behavioral regression passes.
- No production deployment, hosted Supabase migration, scheduler configuration, or production setting was changed. The former `feat/admin-p0-p8` branch remains untouched.
- P6 COD-only implementation is merged; Razorpay/online payments remain explicitly excluded. P7 and P8 are complete and merged. PR #50 is the P8 release-readiness merge; the branch `feat/p8-release-readiness` is historical.


## P6.4 implementation closeout (2026-12-06)

- Implemented on `feat/p5-closeout` and merged through PR #3 on 2026-12-07 (`525573a2520bb1925c3eb1c8bb0af4f5cc27844c`).
- New subscriptions are tagged prepaid only by the trusted `subscription.cod.activated` audit event; historical/directly inserted legacy subscriptions remain `legacy_per_delivery`.
- Added full-package COD collection, day allocation snapshots, scheduler gate, customer refund requests, Primary Admin approval/rejection and wallet ledger credit.
- Added customer wallet balance/history and subscription refund-request UI, Primary Admin refund queue and first-delivery package collection action.
- Added optional wallet redemption at one-time COD checkout; cancellation before delivery restores the wallet credit. COD closeout excludes fully wallet-paid orders with no cash due.
- No production/hosted Supabase migration or production deployment was performed as part of P6.4 implementation. PR #3 was merged; Production rollout remains separately gated.
