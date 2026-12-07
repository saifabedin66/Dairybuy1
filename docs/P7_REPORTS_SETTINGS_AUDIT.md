# Dairybuy P7 Reports & Settings — Repository Audit

**Audit date:** 2026-12-07  
**Repository/ref:** `saifabedin66/Dairybuy1` / merged `main` at `525573a2520bb1925c3eb1c8bb0af4f5cc27844c`; current P7.3 branch `feat/p7-3-orders-sales-report`.  
**P6 dependency:** PR #3 merged on 2026-12-07. P7.1 PR #4 and P7.2 PR #5 are merged to `main`. P7.3 PR #6 remains open and mergeable; fresh CI passed on reconciled head `78823877f91f48169b3bd2224cd4d8faafb15593`. No hosted Supabase or production state was changed.

## Executive verdict

P7 has strong foundations but is not yet a coherent reporting/settings workspace. Admin authorization, operational modules, COD reporting, audit logging and a generic settings table already exist. A consolidated Reports route and Settings route are absent from the audited Admin route tree. P7 should begin with report metric definitions and a settings data inventory, then implement bounded read-only report contracts before UI or settings writes.

## 1. Existing Admin route inventory

| Route | Existing capability | P7 gap |
|---|---|---|
| `/admin` | Open one-time orders, upcoming subscription deliveries, failed deliveries | Only three live counts; no financial, subscription, product, delivery trend, inventory or wallet summary |
| `/admin/orders` | One-time COD queue, date/slot/area/status filters, 25-row pagination | No cross-period order/sales aggregates |
| `/admin/subscription-deliveries` | Delivery queue and guarded operational actions | No subscription lifecycle/delivery performance report |
| `/admin/subscription-refunds` | Refund request review with package COD/payment/day-allocation evidence | No cross-period refund/wallet reconciliation |
| `/admin/cod` | Existing financial detail report, 50-row pagination, date/area/staff filters and date/area/slot closeout summary | Reuse as canonical COD report; add Reports navigation, do not duplicate ledger |
| `/admin/inventory` | Inventory, receipts, stock adjustments, reservation visibility, stock/reservation audit RPCs | No historical inventory report workspace |
| `/admin/customers` | Customer search and recent customer activity | No customer cohort reporting |
| `/admin/catalogue` | Category/product/variant/image management | No product performance report |
| `/admin/vendors`, `/admin/pricing` | Vendor mapping, current/historical prices and effective dates | Domain modules exist; do not duplicate in generic settings |

Admin layout navigation contains the above operational modules but no Reports or Settings entry.

## 2. Database and security baseline

### Reporting sources found in migration history
- Commerce: `orders`, `order_items`, `payments`, `subscriptions`, `subscription_items`, `subscription_deliveries`.
- COD: `cod_collections`, collection adjustments and cash handover records/items; P6 adds authoritative COD collection and closeout RPCs.
- P6 refunds/wallet: subscription refund requests and request-day allocations, subscription day allocations, package cash collections, customer wallet accounts/transactions, wallet redemption and cancellation reversal.
- Inventory: `inventory`, `inventory_movements`, receipts, adjustments and reservation ledger/RPCs.
- Product dimensions: `products`, `product_variants`, `categories`, `vendor_prices`.
- Operations dimensions: `service_areas`, `delivery_slots`, customer activity events.
- Audit: `audit_logs`.

P6 PR #3 is now merged. The generated database types on the new `main` baseline include package billing, day allocations, package cash collections, wallet accounts/transactions and refund requests. The P6.3 COD closeout RPC is present. The P7.1 first RPC intentionally keeps COD cash and subscription package billing out of the order-value aggregate.

### Settings foundation
Phase 4 schema defines `public.app_settings(key varchar(100) primary key, value jsonb not null, description, updated_by, updated_at)`. The baseline RLS migration enables RLS and defines public SELECT (`app_settings_read_all`) and Admin-only modification (`app_settings_modify_admin_only`) policies. The Phase 4 seed migration explicitly inserts `delivery_fee_paise` and `default_timezone`; these are seed keys, not a complete inventory of current live rows.

**Security implication:** this is a legacy generic JSONB primitive, not a safe credential vault. Before enabling any edit UI, inventory live keys, all application readers/writers, grants and later policy changes. Never store or expose API keys, passwords, tokens, SMTP/Supabase credentials or payment-provider secrets. Do not build an arbitrary JSON editor. Keep service areas, slots, catalogue, vendor pricing, stock, COD and refunds in their dedicated domain modules.

### Audit foundation
The schema defines `audit_logs`; baseline RLS includes an Admin-read policy. The P0 security migration adds a Primary-Admin-only audit writer that validates the current actor, action/table/record fields, bounds JSON payload size and recursively redacts credential-like keys.

Settings writes must be atomic with their audit event. Never trust a client-supplied actor ID. Inspect all current audit writers and grants before exposing an audit report.

### Authorization
Existing Admin pages/layout use `requireAdmin()`; the database security foundation defines the single Primary Admin predicate. Every new report page, export handler and settings RPC/action must independently enforce this boundary. Hiding navigation is not authorization.

## 3. COD reporting already exists — preserve it

The COD page defaults to the prior 30 days through Kolkata today, validates a date range up to 367 calendar days, validates area/staff UUIDs, requests 50-row pages from `get_admin_cod_financial_report_page`, and requests grouped closeout totals from `get_admin_cod_closeout_summary`. The closeout summary groups by business date, service area and delivery slot and distinguishes expected, recorded, verified, unverified, unrecorded and variance amounts. The P6.3 RPC is read-only and checks Primary Admin authorization; the P3.3 paginated detail RPC is bounded and Admin-authorized.

P7 must link/reuse this module. Do not create a second COD collection source or collapse recorded and verified cash into one metric.

## 4. Key findings

1. Dashboard has only three operational counts and no shared period/filter contract.
2. No general `/admin/reports` route exists in the audited route tree.
3. No `/admin/settings` route exists.
4. No general sales/order, subscription KPI, product performance, combined delivery, historical inventory or refund/wallet report route was found.
5. No report export route was found in the audited Admin route tree.
6. `app_settings` exists but its actual live keys, all readers/writers and final deployed grants have not been inventoried; settings write capability is therefore not ready.
7. Settings live-key/reader/writer inventory remains incomplete; do not enable settings editing until it is verified.

## 5. P7 implementation checkpoints

- P6 PR #3 merged to `main` as `525573a2520bb1925c3eb1c8bb0af4f5cc27844c`.
- New branch `feat/p7-1-reporting-foundation` was created from that exact merge commit.
- Added migration `20261207100000_p7_1_admin_reporting_order_summary.sql` with a bounded, Primary Admin-only, read-only one-time-order aggregate. Created cohort uses Kolkata-local `created_at`; delivered cohort uses `delivery_date`. Result fields are counts and integer paise only; no customer PII.
- Added typed server service, generated RPC type, date/UUID/status validation, unit tests and pgTAP contract/behavior tests. CI passed on commit `9254859b422b514e9360395d7ec266bea83715fa` (verify, auth-e2e, database-rbac, load-smoke). PR #4 is merged to `main`.
- P7.2 added the Primary Admin-protected `/admin/reports` overview, Kolkata date/area/slot/status filters, one-time order cohort metrics, COD reconciliation link and Reports navigation/dashboard entry. CI passed on `c7639f3eaea28e5731d257bd5b0632390925de6c` (verify, auth-e2e, database-rbac, load-smoke). PR #5 is merged to `main`.
- P7.3 Orders & Sales adds `private/public.get_admin_reporting_order_status_breakdown(date,date,uuid,uuid)`: one-time order counts and gross paise grouped by current status for a Kolkata created-date cohort. Delivered counts/value remain a separate `delivery_date` cohort from P7.1. Subscription orders are excluded; gross value is before wallet settlement. The RPC has narrow authenticated wrapper grants and an internal Primary Admin check.
- P7.3 Subscriptions adds `private/public.get_admin_reporting_subscription_summary(date,date,uuid,uuid)` and `/admin/reports/subscriptions`. It separates current subscription status and legacy/prepaid billing counts, actual full-package COD collections (unique once per prepaid subscription), subscription delivery outcomes by delivery date, and approved wallet refund credits from the immutable wallet ledger. Each source has its own documented date cohort; results contain aggregate values only and no customer PII.
- P7.3 database behavior assertions reuse the end-to-end P6.4 prepaid package/wallet fixture to prove package COD is counted once, deliveries are counted as delivery rows, wallet refunds are actual approved wallet credits, and ordinary customers are denied. A separate P7.3 subscription RPC contract test checks grants, Primary Admin guard, bounded dates, pinned search paths and output shape.
- Full CI passed on reconciled PR #6 head `78823877f91f48169b3bd2224cd4d8faafb15593`: Auth PR checks (verify, database-rbac, auth-e2e) and Storefront performance regression (load-smoke). PR #6 is open and mergeable.
- The repository's GitHub code-search endpoint returned zero results with `incomplete_results=true`; this is **not** proof that `app_settings` has no code readers/writers. Exhaustive source usage/grant inventory remains open. No settings edit UI or write RPC is in scope yet.
- No migration was applied to hosted/production Supabase; no production deployment was made.

## 6. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Order value mislabeled as revenue/cash | Separate delivered order value, cash recorded, cash verified and wallet credits |
| Subscription package counted on every delivery | Count full package COD once; report delivery events separately |
| Wallet confused with cash refund | Wallet is non-withdrawable credit/liability, not bank payout |
| Historical prices drift | Use order-item snapshots and subscription allocation records, not current catalogue price |
| Timezone drift | All business-date filters/grouping use Asia/Kolkata |
| PII leakage | Admin-only RPCs, minimal columns and cross-customer isolation tests |
| Slow/unbounded reporting | Bounded ranges, stable pagination, query-plan review and justified indexes |
| Unsafe generic settings | Explicit typed allowlist, no secrets, narrow write RPCs, atomic audit |
| Lost settings updates | Optimistic version checks and conflict handling |
| CSV formula injection | Neutralize dangerous spreadsheet prefixes and test adversarial cells |

## 7. Readiness verdict

| Area | Status |
|---|---|
| Primary Admin guard | Existing foundation; reuse and test |
| Admin shell | Existing; Reports/Settings nav needed |
| COD report | Existing; reuse |
| Other reports | P7.1/P7.2 workspace and P7.3 Orders & Sales + Subscriptions first slices passed CI; remaining P7.3 modules are pending |
| Settings schema | Exists, generic JSONB; inventory and hardening required |
| Settings UI/actions | Absent in audited Admin routes |
| Audit writer | Existing protected writer; verify current use/grants |
| P6 dependency | PR #3 merged; post-merge source baseline refreshed |
| Production state | Not inspected or changed |

**Conclusion:** P7.1 and P7.2 are merged to `main`. P7.3 Orders & Sales and Subscriptions remain under PR #6; reconciled head `78823877f91f48169b3bd2224cd4d8faafb15593` passed fresh CI and PR #6 is mergeable. P7.3 continues incrementally with read-only, bounded reporting contracts. Settings remain read-only until actual live keys, grants, readers/writers and the typed allowlist are exhaustively verified. P7.4 CSV export implementation passed CI on `4c6737b5766f990c2514dfc97f198dadf39d4618`. Subsequent changes to its branch were documentation-only (three plan/audit files); PR #7 is open and mergeable, stacked on PR #6. No hosted/production migration or deployment has been performed.

## 8. Sources inspected
`docs/ADMIN_P0_P8_EXECUTION_PLAN.md`; Admin home/layout, orders, COD, subscription refunds, customers, inventory, catalogue, vendors and pricing pages; Phase 4 schema/RLS migrations; P0 single-Admin/audit foundation; P3.3 paginated COD report migration; P6.1 collection and P6.3 closeout migrations.
