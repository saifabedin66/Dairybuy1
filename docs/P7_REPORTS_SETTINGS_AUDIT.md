# Dairybuy P7 Reports & Settings — Repository Audit

**Audit date:** 2026-12-07  
**Repository/ref:** `saifabedin66/Dairybuy1` / current P7 implementation branch `feat/p7-3-orders-sales-report` and planning branch `feat/p7-reports-settings`.  
**P6 dependency:** PR #3 merged to `main` as `525573a2520bb1925c3eb1c8bb0af4f5cc27844c`. This remains a repository-only audit; no hosted Supabase or production settings were changed.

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

Refresh exact columns and constraints after P6 PR #3 merges; do not write P7 SQL against an assumed/unmerged schema.

### Settings foundation
Phase 4 schema defines `public.app_settings(key varchar(100) primary key, value jsonb not null, description, updated_by, updated_at)`. The baseline RLS migration enables RLS and defines public SELECT (`app_settings_read_all`, `USING (TRUE)`) and Admin-only `FOR ALL` modification (`app_settings_modify_admin_only`). The four historical seed keys and preliminary findings are recorded below. Effective table grants and live rows are now verified read-only in both Dev and Production; see the Live Supabase verification section below.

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
7. P6 PR #3 is open; wallet/refund report implementation must wait for merged schema baseline.

## 5. Risks and mitigations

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

## 6. Readiness verdict

| Area | Status |
|---|---|
| Primary Admin guard | Existing foundation; reuse and test |
| Admin shell | Existing; Reports/Settings nav needed |
| COD report | Existing; reuse |
| Other reports | Not consolidated / mostly absent |
| Settings schema | Exists, generic JSONB; inventory and hardening required |
| Settings UI/actions | Absent in audited Admin routes |
| Audit writer | Existing protected writer; verify current use/grants |
| P6 dependency | PR #3 open; refresh after merge |
| Production state | Not inspected or changed |

**Conclusion:** P7 planning can proceed. P7 implementation is not ready until PR #3 merges and the actual `app_settings` keys/grants/readers/writers are inventoried. Start with read-only report contracts and metric definitions. Keep settings read-only until the allowlist and transactional audit boundary are approved.

## 7. Sources inspected
`docs/ADMIN_P0_P8_EXECUTION_PLAN.md`; Admin home/layout, orders, COD, subscription refunds, customers, inventory, catalogue, vendors and pricing pages; Phase 4 schema/RLS migrations; P0 single-Admin/audit foundation; P3.3 paginated COD report migration; P6.1 collection and P6.3 closeout migrations.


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
