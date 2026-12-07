# Dairybuy P7 — Reports & Settings Master Implementation Plan

**Status:** P7 authorized by owner on 2026-12-07. P7.1 PR #4 and P7.2 PR #5 are merged to `main`. P7.3 Orders & Sales and Subscriptions passed fresh CI on reconciled head `78823877f91f48169b3bd2224cd4d8faafb15593` (Auth PR checks and Storefront performance regression). PR #6 is open and mergeable; not merged.  
**Planning branch:** `feat/p7-reports-settings` (documentation-only, retained). **Current implementation branch:** `feat/p7-3-orders-sales-report`, carrying the P7.1/P7.2 prerequisites plus P7.3 modules.  
**P6 dependency:** PR #3 merged on 2026-12-07 as `525573a2520bb1925c3eb1c8bb0af4f5cc27844c`.  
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
- **Validated:** `get_admin_reporting_order_summary(date,date,uuid,uuid,text)` returns one-time created-cohort and delivered-cohort counts/gross value in integer paise. Created cohort uses `created_at` in Asia/Kolkata; delivered cohort uses `delivery_date`; gross value is `subtotal_paise + delivery_fee_paise` before wallet settlement. A fully wallet-settled order remains in gross sales; COD cash and wallet credits remain separate. PR #4 CI passed on `9254859b422b514e9360395d7ec266bea83715fa`.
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
**Validated first slices on `feat/p7-3-orders-sales-report` (CI passed on `f5e1148f1a718c6b1bf4dda8bf880ba7f74c1758`):**

- **Orders & Sales:** Primary Admin-only current-status breakdown for one-time orders in a Kolkata creation-date cohort, with gross value before wallet settlement, plus a separate delivered cohort by delivery date. Area/slot filters and pgTAP behavior/security coverage are included. This is a current-status snapshot, not historical status-at-period-end.
- **Subscriptions:** Primary Admin-only lifecycle summary split by current status and legacy/prepaid billing model; package COD cash from the unique full-package collection ledger; delivery outcomes from subscription delivery rows by delivery date; and wallet refund totals from approved immutable wallet credit entries. Subscription creation, collection, delivery and wallet-credit cohorts use their own explicitly documented date fields. No customer PII is returned.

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
| Delivered gross order value | Sum `subtotal_paise + delivery_fee_paise` for delivered orders in an explicitly named Kolkata business-date cohort; includes fully wallet-settled orders. Payable-after-wallet, COD cash and wallet credits are separate metrics |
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

1. **Done:** P6 PR #3 merged; P7 implementation branch refreshed from `main` and exact P6 schema rechecked.
2. Complete remaining P7.0 settings key/grant/reader/writer inventory; do not enable settings UI until complete.
3. P7.1 reporting contracts/security/tests and P7.2 Reports overview have passed CI and are merged to `main` via PRs #4 and #5.
4. P7.3 Orders & Sales and Subscriptions passed fresh CI on reconciled head `78823877f91f48169b3bd2224cd4d8faafb15593`; PR #6 is open and mergeable. P7.4 export implementation CI passed on `4c6737b5766f990c2514dfc97f198dadf39d4618`; its subsequent 10 commits changed only the three documentation files, with no CSV implementation changes. PR #7 is open and mergeable, stacked on PR #6.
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
