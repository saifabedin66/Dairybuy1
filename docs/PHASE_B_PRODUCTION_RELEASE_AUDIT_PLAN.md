# Phase B — Production Release Readiness Audit (Read-Only)

**Status:** Planning baseline created after P1-1 governance closeout  
**Repository:** `saifabedin66/Dairybuy1`  
**Baseline:** `main` at `27092faca235556872fa1a673ce5c074c01a5541`  
**Mode:** Read-only evidence gathering; no Production writes or deployment actions.

## 1. Specify

### Problem

P0–P8 application implementation is recorded as complete and merged, but the current production release state is not established by repository CI alone. Existing production runbooks and parity notes contain dated snapshots and explicitly warn that they are not current release authorization.

### Outcome

Produce a current, evidence-backed release-readiness report for the exact baseline commit. Separate repository facts, Dev state, Production state, Hostinger deployment state, and unresolved owner decisions. Do not infer parity or deployment success.

### Users and operational impact

Primary Admin and customers depend on the currently deployed Dairybuy application, Supabase Production schema/data, inventory and subscription scheduler. This audit must not disturb live service.

### In scope

- Exact current `main` SHA, PR/CI status, and generated ordered migration manifest.
- Read-only Supabase Dev and Production migration ledger comparison against that manifest.
- Schema/function/grant/RLS policy comparison for relevant public objects, including security-sensitive differences.
- Read-only Hostinger Git integration source, deployed commit/build identity, Node 22/Next.js runtime configuration, and deployment history.
- Current deployed-artifact dependency scan and source-lockfile comparison.
- Recent runtime logs for redirect/network failures, order/stock rejections, scheduler errors and database/RPC failures.
- Read-only production health endpoints and public storefront behavior, without creating orders or changing data.
- Evidence quality, freshness, owner-gated blockers, rollback prerequisites and a release decision matrix.

### Explicit non-goals

- No production migration, migration repair, schema/data/ledger write, wallet/COD/inventory/order mutation.
- No Hostinger repository reconnection, build, restart, deployment, environment replacement or DNS change.
- No cron/scheduler invocation or manual production checkout/order.
- No production backup creation or restore test unless separately approved.
- No RLS/grant/auth/service-role policy change.
- No branch-protection/ruleset/admin-bypass change.
- No online payment gateway, notifications or new product/business capability.

## 2. Clarify — decisions already locked

- Canonical repository: `saifabedin66/Dairybuy1`; production host: Hostinger; production database: Supabase Production.
- Node.js 22.
- One Primary Admin identity; recovery contact is not a second login.
- COD-only; no Razorpay or online gateway.
- Delivery windows: 08:00–11:00 and 17:00–21:00 Kolkata time; cutoffs 07:00 and 16:00.
- Production operations require separate, explicit approval for the exact action and target.
- A successful GitHub merge/CI run is not proof of Hostinger deployment or Supabase schema parity.

## 3. Audit plan

### B1 — Repository and CI baseline

1. Resolve exact `main` SHA after PR #88.
2. Enumerate all workflows triggered by that commit and distinguish skipped-by-path, pending, success and failure.
3. Generate migration manifest directly from that SHA; record count, ordered versions, duplicate/alias diagnostics and latest migration.
4. Inspect migration workflow guards and ensure no stale hard-coded count/pending-version assumptions remain.
5. Record package-lock dependency tree and current source audit results from the exact SHA.

**Exit:** immutable baseline SHA and reproducible source manifest are recorded.

### B2 — Supabase read-only parity

1. Confirm project identity before querying either environment; never print credentials.
2. Export Dev and Production migration ledger rows read-only.
3. Compare each ledger to the exact source manifest; classify exact matches, missing versions, extra versions, name/version aliases and body mismatches.
4. Compare relevant schema objects: tables/columns/constraints, function signatures and definitions, grants, RLS enabled state and policy definitions.
5. Inspect security-sensitive differences for Primary Admin, customer isolation, wallet/refund, COD, inventory and audit tables.
6. Use checked-in migrations as the source of truth; do not reconstruct or modify schema from live state.

**Exit:** each difference has exact evidence, risk, dependency and proposed remediation class. No automatic remediation is performed.

### B3 — Hostinger deployment identity and runtime

1. Read current Git integration owner/repository/branch and deployment enablement.
2. Read current deployed commit/build ID/time and compare with canonical `main`.
3. Read runtime/build settings and masked environment-variable key names only; never retrieve or emit secret values.
4. Read current dependency scanner results and map findings to the deployed artifact's lockfile/build.
5. Inspect recent runtime logs for recurring redirect fetch errors, stock/COD rejections, cron and RPC/database errors.
6. Read current deployment history and identify the last known-good rollback candidate without changing it.

**Exit:** source-to-deployed-artifact identity and unresolved operational observations are evidence-backed.

### B4 — Live read-only smoke

1. Request public homepage, `/api/health`, `/api/catalogue`, and `/api/vendors/milk` only if the endpoints remain safe/read-only.
2. Verify response status, cache/security headers, catalogue/pricing shape and delivery policy.
3. Do not authenticate as a customer, create an order, change inventory, invoke a cron route or trigger any write endpoint.
4. Redact customer data, tokens and secret values from all evidence.

**Exit:** read-only public health is recorded with timestamp and response summaries.

### B5 — Release decision and remediation plan

Classify each finding:
- **Ready:** verified and no action required.
- **Code remediation:** requires a new isolated, phase-approved PR.
- **Dev-only reconciliation:** requires a separate approved Dev write plan.
- **Production migration:** blocked pending separate exact-version approval, backup/recovery evidence and reviewed workflow.
- **Hosting/source correction:** blocked pending separate explicit Hostinger change approval.
- **Operational follow-up:** requires an owner decision or monitored observation.

Deliver a go/no-go matrix with exact evidence, risks, dependencies, recommended order, rollback requirements and owner approvals still needed.

## 4. Task breakdown and dependencies

| Task | Depends on | Deliverable | Completion criteria |
|---|---|---|---|
| B1.1 Freeze repository baseline | None | SHA and workflow inventory | Exact SHA verified |
| B1.2 Generate source migration manifest | B1.1 | Ordered manifest summary | Reproducible from exact SHA |
| B2.1 Read-only ledger comparison | B1.2 | Dev/Production ledger diff | Every row classified |
| B2.2 Schema/security comparison | B2.1 | Schema, grants, functions and RLS diff | Security-sensitive differences explained |
| B3.1 Hostinger source/build inspection | B1.1 | Deployment identity report | Source SHA/build identity verified or marked unknown |
| B3.2 Dependency/runtime/log review | B3.1 | Operational findings | Current evidence, secrets redacted |
| B4.1 Public read-only smoke | B3.1 | Endpoint/headers report | No writes; all responses recorded |
| B5.1 Final release decision | B1–B4 | Go/no-go and remediation plan | Every blocker assigned and gated |

## 5. Analyze — contradictions and safeguards

- Historical documents `P8_RELEASE_RUNBOOK.md`, `HOSTINGER_PRODUCTION_RELEASE_CHECKLIST.md`, and `PHASE_A_SUPABASE_PARITY_AUDIT_2026-12-09.md` contain dated snapshots. Their counts, deployment source and findings must not be copied as current facts.
- `ADMIN_P0_P8_EXECUTION_PLAN.md` says P0–P8 implementation is complete and Production release remains separately gated. This Phase B is release verification, not a reopening of completed P0–P8 feature scope.
- `DAIRYBUY_REMAINING_WORK_MASTER_AUDIT.md` is based on an older main SHA; its findings require revalidation against the new baseline.
- Do not treat equal migration counts, equal RLS policy counts, green local CI or a successful build as proof of schema/security parity.
- Stop if project identity, exact deployed commit, ledger source or read-only access cannot be established.
- Do not run any command or workflow that can write to Production, even if it is labelled reconciliation or verification, without inspecting its implementation and obtaining separate approval.

## 6. Implementation boundary and release gates

This phase produces an audit report and a sequenced remediation proposal only. It does not itself authorize implementation changes to application code, Dev or Production.

After the report, each code/Dev/Production/Hostinger remediation must have its own scoped specification, explicit approval, isolated task group, tests, exact-head review and release gate. Production migrations, ledger repairs, environment edits, deployment, scheduler invocation and DNS changes always require separate explicit approval.

## 7. Required final report

- Exact source SHA and migration manifest count/latest version.
- Dev and Production ledger/schema/RLS/grant/function comparison.
- Hostinger Git source, deployed SHA/build, runtime and dependency evidence.
- Current read-only endpoint and runtime-log findings.
- Go/no-go status and blocker severity.
- Ordered remediation tasks, dependencies and explicit owner approvals required.
- Confirmation that no Production writes, deployments, environment changes, cron calls or live transactions occurred.
