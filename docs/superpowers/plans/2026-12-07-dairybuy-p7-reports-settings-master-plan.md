# Dairybuy P7 — Reports & Settings Master Implementation Plan

**Status:** P7 authorized by owner on 2026-12-07. P7.1/P7.2 merged; P7.3/P7.4 branches implemented and under PR review; P7.5 inventory started.  
**Planning branch:** `feat/p7-reports-settings` (documentation-only).  
**P6 dependency:** PR #3 merged to `main` as `525573a2520bb1925c3eb1c8bb0af4f5cc27844c`; implementation branches were refreshed/reconciled against the merged baseline.  
**Timezone:** Asia/Kolkata. **Money:** integer paise in database; INR only at display/export boundary.

## 1. Goals and exclusions

Deliver a trustworthy Primary Admin reporting workspace across orders/sales, subscriptions, products, delivery, COD, inventory, refunds and wallet, plus safe bounded CSV exports and a typed, audited Admin Settings workspace.

Hard exclusions: Razorpay/online gateway/webhook/credentials, cash/bank/UPI refund payout, second Admin or staff roles, notifications, CRM/marketing automation, seller portal, marketplace, arbitrary SQL/report builder, unrestricted JSON editor, mutation of historical financial/operational records, production/hosted Supabase migration or deployment. P8 remains separately gated and unauthorized by this plan.

## 2. Work breakdown

### P7.0 — Audit and definitions (this plan)
- Complete route/schema/security inventory.
- Define metric source, cohort date, statuses, timezone, filters and reconciliation rule before coding.
- Inventory actual `app_settings` keys, grants, policies and every reader/writer.
- Refresh exact P6 schema after PR #3 merge.
**Exit:** no ambiguous metric or setting is implemented.

### P7.1 — Reporting contracts and database layer
- Shared typed filter contracts: date range, service area, slot, status, page/limit.
- Purpose-built read-only aggregate RPCs for multi-table calculations.
- Primary Admin authorization inside privileged RPCs; narrow grants and safe invoker wrappers.
- Bounded date ranges, stable ordering, deterministic pagination; indexes only when query plans justify them.
- Kolkata business-date semantics; bigint/paise arithmetic and overflow checks.
- Minimal PII; never return unnecessary customer identity in aggregate results.
**Exit:** pgTAP authorization, RLS, date-boundary, pagination and reconciliation tests pass.

### P7.2 — Reports workspace and dashboard
Add `/admin/reports` with shared date presets/from-to, area, slot and status filters, clear-filter state, data freshness and metric definitions. Keep the three existing operational dashboard counts. Add only reconciled metrics: delivered order value/count, cash recorded/verified, active subscriptions, delivery completed/failed, wallet credits/refunds and inventory exceptions. Keep order value, cash and wallet clearly separate.
**Exit:** dashboard metrics reconcile against fixed fixtures and are Admin-only.

### P7.3 — Report modules (incremental)
1. **Orders & sales:** placed/cancelled/delivered counts and values; delivery-date and creation-date cohorts explicitly labelled.
2. **Subscriptions:** active/paused/cancelled/completed; prepaid vs legacy; package COD once; delivery outcomes and wallet refunds.
3. **Products:** order-line quantities/value by product/variant; use historical order snapshots, not current prices; separate one-time and subscription dimensions.
4. **Delivery:** due/dispatched/completed/failed/cancelled by date/slot/area; keep one-time orders and subscription delivery rows distinct.
5. **COD:** link to existing `/admin/cod`; preserve expected/recorded/verified/disputed/unrecorded semantics.
6. **Inventory:** available/reserved/safety stock, receipts, adjustments and reconciliation exceptions; centrally supplied milk is not physical stock.
7. **Refunds & wallet:** requests, approved/rejected amounts, wallet credits, redemption/reversal and current liability; no cash payout claims.
8. **Audit activity:** optional read-only audit history after verifying access policy and data minimization.
**Exit:** every report has a metric dictionary, bounded query, stable filters, reconciliation fixtures and explicit empty/error states.

### P7.4 — CSV exports
- Export the exact filtered dataset used by the report; no second calculation path.
- Server-side Primary Admin guard, hard date/row caps, chunked reads and safe filenames.
- Correct CSV quoting and formula-injection neutralization for cells beginning `=`, `+`, `-`, `@`, tab or carriage return.
- UTF-8, Kolkata timestamp, integer-paise calculations and explicit INR presentation.
- Minimize PII; audit export events where appropriate without logging report contents.
**Exit:** auth, filter parity, caps, formula injection, large datasets and leakage tests pass.

### P7.5 — Settings inventory and read-only UI
- Inventory real `app_settings` keys and all readers/writers before deciding editability.
- Create allowlist: key, type/schema, default/current value, description, owner, impact, validation and effective-time semantics.
- Unknown keys read-only; no generic JSON editor.
- Build `/admin/settings` read-only first.
- Keep service areas, delivery slots, pricing, catalogue, stock, COD and refunds in domain modules.
- Prohibit all secrets, payment-provider configuration, credentials and unrestricted feature flags.
**Exit:** every displayed setting has known source/type/owner; no secret is exposed.

### P7.6 — Settings writes and audit
- Narrow action/RPC per approved settings group; no broad direct table write grants.
- Validate at app and DB boundaries; optimistic version check for concurrent updates.
- Setting update and audit event in one transaction; actor derived from `auth.uid()`.
- Capture allowlisted key, redacted old/new values, reason and timestamp.
- Confirm high-impact changes and explain when they take effect.
- Roll back through a new audited change, not history deletion.
**Exit:** no unaudited setting mutation; customer/anonymous users cannot read restricted values or write.

### P7.7 — Integrated verification and closeout
Run lint, typecheck, unit tests, build, DB lint/security advisors, pgTAP/RLS, auth E2E, mobile Admin smoke and performance. Reconcile report fixtures including cancellation, refund, wallet redemption, fully wallet-settled COD and disputes. Review query plans, pagination and export memory. Record exact commit/CI evidence.
**Exit:** all P7 acceptance criteria pass; merge/production remain separately gated.

## 3. Metric dictionary — minimum rules

| Metric | Definition |
|---|---|
| Delivered order value | Sum authoritative order totals for delivered orders in explicitly named Kolkata business-date or creation-date cohort |
| Cash recorded | Sum persisted COD collection amounts; not the same as verified cash |
| Cash verified | Sum collection rows in verified status only |
| Unrecorded COD | Delivered COD orders without collection row; exclude fully wallet-settled orders with no cash due |
| Wallet credit | Approved amount credited to non-withdrawable wallet; not a cash refund |
| Wallet liability | Wallet account balances reconciled to immutable credit/debit transaction ledger |
| Subscription package COD | Full package cash collected once at first actual delivery; later deliveries are not new receivables |
| Product value | Historical order-line/package snapshots, not current catalogue prices |
| Delivery completion | Count delivery records by type; do not double-count parent subscription and generated delivery rows |

If source data cannot reconcile a metric, do not publish it until the business definition is resolved.

## 4. Security, performance and UX requirements

- Reuse `requireAdmin()`; protect pages, actions, exports and RPCs independently.
- No service-role key in browser code; no client-side auth as sole boundary.
- Bounded queries, validated filters, stable pagination and measured indexes.
- Asia/Kolkata for business-date calculations.
- Minimize customer PII; redact secrets in audit snapshots.
- Accessible labels, keyboard/mobile support, clear loading/error/empty states.
- Charts must not imply trends when buckets or cohorts are incomplete.
- Preserve all existing operational modules and invariants.

## 5. Proposed route structure

- `/admin/reports` index/overview
- `/admin/reports/orders`
- `/admin/reports/subscriptions`
- `/admin/reports/products`
- `/admin/reports/deliveries`
- `/admin/reports/inventory`
- `/admin/reports/refunds-wallet`
- `/admin/reports/audit` only if audit data review approves it
- `/admin/settings` inventory/read UI
- Protected server-side export route/actions
- `src/lib/services/admin-reports/*`, `src/lib/services/admin-settings/*`
- Additive reviewed Supabase migrations and `supabase/tests/database/p7_*.test.sql`

Do not create empty placeholder routes; final paths may change after P7.1 design review.

## 6. Sequencing and dependencies

1. P6 PR #3 merges; refresh from main and verify exact schema.
2. Complete P7.0 metric definitions and settings key/grant/reader/writer inventory.
3. P7.1 database contracts/security/tests.
4. P7.2 dashboard, then P7.3 report modules incrementally.
5. P7.4 exports reuse report query/filter contracts.
6. P7.5 settings inventory/read UI; P7.6 writes only after allowlist review.
7. P7.7 full regression and closeout.
8. P8 remains a separate phase requiring explicit authorization.

## 7. Owner decisions (only if audit cannot resolve)
- Dashboard headline: delivered order value by delivery date, or placed order value by creation date. Both may be shown separately if clearly labelled.
- Which existing `app_settings` keys, if any, should be editable. Unknown keys default read-only.
- Whether each CSV should include customer name/order number or remain aggregate-only. Default aggregate-only unless operational need is documented.

## 8. Completion checklist
- [ ] P7 audit and metric dictionary approved.
- [ ] P6 dependency merged; schema baseline refreshed.
- [ ] Reporting RPCs, grants, indexes and pgTAP tests pass.
- [ ] Dashboard and selected reports reconcile to fixtures.
- [ ] CSV exports are bounded, protected and formula-safe.
- [ ] Settings allowlist and data classification reviewed.
- [ ] Settings changes are atomic, versioned and audited.
- [ ] Full P7 CI and closeout report pass.
- [ ] No merge or production rollout without separate owner approval.


## P7.5 preliminary settings inventory — 2026-12-07

This is a repository-derived preliminary inventory, **not a complete live-database inventory**. No settings UI, write action, or migration is authorized by these findings.

| Item | Verified repository evidence | Current decision |
|---|---|---|
| Table | `public.app_settings` has `key varchar(100) PRIMARY KEY`, `value jsonb NOT NULL`, nullable `description`, nullable `updated_by` FK to `auth.users(id)` with `ON DELETE SET NULL`, and `updated_at timestamptz DEFAULT now()`. | Generic JSONB storage; not a typed settings contract or secret vault |
| Seed: `delivery_fee_paise` | JSONB numeric seed `400`; description says ₹4.00 per delivery. | Do not expose as editable: current pricing logic uses product/vendor price snapshots and an order-level delivery component; confirm all price paths before considering this key |
| Seed: `min_milk_litres` | JSONB numeric seed `0.5`; description says minimum orderable milk volume per delivery. | Domain rule; keep in validated catalogue/checkout configuration, not generic JSON editor |
| Seed: `default_timezone` | JSONB string `Asia/Kolkata`. | Application business-date logic currently hard-codes Asia/Kolkata in inspected delivery-time/reporting services; changing this generically could break cohort/cutoff semantics |
| Seed: `currency_code` | JSONB string `INR`. | Display/business invariant; not currently approved as editable |
| RLS | RLS is enabled. Baseline `app_settings_read_all` SELECT policy is `USING (TRUE)`; `app_settings_modify_admin_only` is `FOR ALL` guarded by `public.is_admin_or_owner()`. | Broad read policy is unsafe for secrets. Any role with table SELECT privilege can read all rows; effective grants must be verified against the actual database |
| Grants | The inspected baseline RLS/schema files contain no explicit table-level GRANT/REVOKE for `app_settings`. The inspected sensitive-table grant hardening migration does not include it. | Effective privileges were subsequently verified read-only in both Dev and Production; see the Live Supabase verification section below |
| Runtime readers/writers | The inspected delivery config service reads `delivery_slots`; delivery clock uses a fixed Asia/Kolkata constant; pricing service uses typed constants/vendor pricing. No `app_settings` access was found in these inspected files. | Not exhaustive: GitHub code-search returned zero matches with `incomplete_results=true`; every application reader/writer is **not yet verified** |
| Live rows | Only four seed keys are evidenced in migration history. | Seed data is not proof of current live rows; live database contents unavailable in this repository-only audit |
| Admin UI | No `src/app/admin/settings` route or settings service exists in the inspected branch tree. | Read-only settings UI remains blocked pending complete inventory and grant review |

### P7.5 safety gate

1. Obtain a complete source search for every `app_settings` read/write path and inspect all migrations that can alter its grants/policies.
2. Read live `app_settings` rows and effective table privileges from the intended Supabase environment; do not substitute seed rows for live data.
3. Classify each key by owner, type/schema, default/current value, operational impact, validation, effective-time semantics, and whether it is safe to display.
4. Keep unknown keys and all credentials/secrets hidden and non-editable. No generic JSON editor.
5. Keep service areas, delivery slots, catalogue, vendor pricing, inventory, COD and refunds in their dedicated domain modules.
6. Only after steps 1–4 pass, design a Primary Admin-only read-only UI. Settings writes remain a separate P7.6 gate with narrow operations and atomic audit logging.

**P7.5 result so far:** schema and four historical seed keys identified; baseline RLS policy identified; effective grants and live rows are verified in both environments; exhaustive runtime reader/writer inventory remains open. No settings code or database state changed.


### Live Supabase verification — 2026-12-07 (read-only)

Queried both `Dairybuy-dev` and `Dairybuy-production`. No SQL writes, migrations, or settings changes were made.

| Key | Dev current value | Production current value | Type | Notes |
|---|---:|---:|---|---|
| `currency_code` | `INR` | `INR` | string | Both seeded values unchanged |
| `default_timezone` | `Asia/Kolkata` | `Asia/Kolkata` | string | Both seeded values unchanged |
| `delivery_fee_paise` | `0` | `0` | number | Both descriptions state free delivery; final supplied milk prices include no extra delivery charge |
| `min_milk_litres` | `0.5` | `0.5` | number | Both seeded values unchanged |

All four rows have `updated_by IS NULL`. The delivery fee row was last updated on 2026-11-25 in both environments; other three rows retain their initial seed timestamps (dev 2026-11-05; production 2026-11-22).

**Effective table privileges (both environments):** `anon`, `authenticated`, `service_role` and `postgres` each have table-level SELECT, INSERT, UPDATE and DELETE privileges.

**Effective RLS policies (both environments):**
- SELECT: `app_settings_read_all`, role `PUBLIC`, predicate `true` — anonymous and authenticated users can read every row because both roles also have SELECT privilege.
- INSERT/UPDATE/DELETE: separate `authenticated` policies guarded by `is_admin_or_owner()`.
- No app_settings trigger, view, or stored function reference was found in either database catalog query.

**Security finding:** the current public SELECT policy exposes all present and future `app_settings` rows to unauthenticated callers. Current live rows contain only the four non-secret configuration values listed above, but the table's generic JSONB design means adding a secret later would expose it. Do not store secrets in this table. A policy/grant hardening migration should be separately reviewed after all application reader paths are confirmed; no production change was made.

**Still open:** exhaustive repository-wide application reader/writer search. GitHub code-search returned zero results with `incomplete_results=true`; selected service files inspected so far do not use `app_settings`, but that is not proof that no other source file does. The read-only Settings UI remains blocked until this source inventory is complete.


### Query-history evidence for readers/writers

Read-only inspection of `pg_stat_statements` (statistics reset: Dev 2026-11-05; Production 2026-11-15) adds the following evidence:

- **Dev:** PostgREST-style SELECT-by-key ran 24 times as database role `authenticated`. This confirms at least one authenticated API read path exists in the observed period, but the parameter values and originating application route are not retained in the normalized query text.
- **Production:** no `authenticated` role query against `app_settings` appeared in the retained statistics; observed SELECTs and UPDATEs were executed as `postgres`.
- **Writes:** UPDATE statements ran 4 times as `postgres` in Dev and 2 times as `postgres` in Production. No authenticated-role UPDATE was present in the retained statistics. The query statistics do not identify whether these privileged writes came from SQL editor, migration/MCP tooling, or another administrative client.
- Database catalog inspection found no stored function, view or trigger referencing `app_settings` in either environment.

These statistics are cumulative since each project's `stats_reset` and may omit statements evicted from the statistics table. They do not replace a complete repository source search or prove that a route does not exist. Trace the authenticated Dev read to its source before changing SELECT policy; otherwise a hardening change could break a legitimate reader.
