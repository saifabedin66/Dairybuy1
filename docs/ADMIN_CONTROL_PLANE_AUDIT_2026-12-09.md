# Admin Control Plane Audit — 2026-12-09

## Scope
Read-only source audit of `main` at `e5cd66e37d920f6f08bab8252be84be66ded96a4`. Reviewed Admin shell/dashboard, one-time orders/detail/actions, catalogue/actions, vendors, pricing/actions, inventory/actions, customers/activity, COD/actions, subscription deliveries/actions, refunds, reports and settings.

This is a repository-source audit, not a live production browser/database audit. No production data, settings, migrations, credentials or deployment were changed.

## Executive finding
Dairybuy has meaningful protected Admin workflows and extensive database/E2E regression coverage, but the current UI is not yet a unified, fully workable control plane. Some modules are intentionally limited/read-only, queues are separated by workflow, and UX patterns vary. Green disposable CI does not prove Hostinger is serving the same commit or prove every live workflow.

## Confirmed findings

### Workspace and navigation
- `src/app/admin/layout.tsx` provides a desktop sidebar and mobile native-details menu. Mobile links have 44px minimum height.
- Primary Admin email is hardcoded in the shell twice instead of being rendered from verified authorization context.
- Navigation has no persistent active-page state, breadcrumbs, global search or contextual quick actions.
- Pages vary in max width, spacing, palette and header structure; no shared table/filter/form/status/confirmation pattern is evident.
- `src/app/admin/page.tsx` shows only three counts: open one-time orders, upcoming subscription deliveries and failed subscription deliveries. It lacks a recent activity feed, cross-domain actionable queues, low-stock signals and separate finance/collection summaries.
- Dashboard copy still says inventory, procurement, cash handover and reporting will be added only after their authorization/audit workflows are complete, although dedicated modules now exist. This copy is stale and confusing.

### Catalogue, vendors and pricing
- Catalogue reads and edits categories, products, variants and image references. UI explicitly says only existing local `/images/` references are supported; external URLs and uploads are not supported.
- Vendor management is an internal supplier directory/mapping UI, consistent with Dairybuy's centrally managed model; no seller portal should be added.
- Pricing uses immediate activation through `set_vendor_price_now`. UI explicitly says future-dated scheduling is not enabled. It describes free delivery and the ₹60 30-day promotion.
- Pricing history is a wide table; no basket-level mixed-cart quote preview, history search/comparison or import-preview workflow was found in the reviewed page.

### Orders and delivery
- `/admin/orders` explicitly queries `order_type = one_time`, with date, slot, area and status filters. Subscription deliveries are separate.
- One-time detail includes immutable order/address snapshots, line items, payment/delivery details and status history. Actions call guarded RPCs; COD collection remains separate from delivery completion.
- Subscription delivery queue has date/status filters and pagination. Actions validate current status and use guarded dispatch/complete/fail RPCs.
- There is no common operational calendar/dispatch board across one-time and subscription deliveries.

### Inventory
- Inventory page reads stock, receipts, adjustments, reservation queue and stock/reservation audit RPCs.
- Mutations use guarded server actions/RPCs, SKU validation and idempotency keys.
- Physical inventory deliberately excludes milk; only active non-milk grocery/dairy SKUs are stocked. Preserve this invariant.
- Reconciliation RPC errors are logged separately from the main query. UI must distinguish audit unavailable from no discrepancies.
- Large multi-purpose page needs clearer sections, stock-at-a-glance and mobile-first action flow without changing ledger semantics.

### Customers and support
- Customer list supports paginated name/email/phone search and shows the latest 40 cross-customer activity events plus latest activity per listed customer.
- Only a subset of activity types are human-readable.
- Reviewed list does not establish a consolidated customer workspace for order, subscription, wallet, address and support history. Do not add destructive account controls without authorization/audit review.
- A realtime status component exists; its actual browser connection has not been proven by source inspection alone.

### Finance and settings
- COD module uses reporting/closeout RPCs and guarded collection, review, discrepancy and handover actions. It correctly distinguishes delivered, collected, verified and handed-over cash.
- Subscription refund review shows request evidence, day allocations, package cash collection and captured COD payment; review action calls `review_subscription_refund`.
- Reports explicitly distinguish gross one-time order value from cash collected. COD, subscriptions, products, deliveries and refunds/wallet have separate reporting routes.
- Finance UI should visually distinguish expected, recorded, verified, disputed and wallet amounts; never collapse them into one revenue number.
- Settings is explicitly read-only. It warns database-stored values may not be active runtime values. Query failure currently still leaves an empty map, which can be confused with missing settings.

### Security and tests
- Reviewed Admin pages call `requireAdmin()`; reviewed mutations use `getAdminContext()` and guarded RPCs.
- CI contains Admin E2E coverage for catalogue/vendor/pricing, reports/settings, mobile workspace, subscription operations and database/RBAC regressions.
- CI passing on disposable Supabase does not prove production schema/data parity, Hostinger commit parity, every UI control or realtime connectivity.
- Supabase leaked-password protection remains a separate Dashboard setting and requires manual verification.

## Remediation priorities

### P0 — Functional truth and integration
1. Inventory every visible control and map it to its read model, server action/RPC, RLS boundary, audit event and customer-facing effect.
2. Add route/action coverage matrix and tests for every critical action. Hide or clearly mark unsupported actions.
3. Reconcile stale dashboard claims with actual modules.
4. Distinguish empty data, zero values, partial query failure and unavailable audit/realtime states.
5. Test end-to-end on disposable Supabase: customer order and subscription creation; delivery generation/dispatch/completion; cancellation; COD collection/verification/handover; refund wallet; catalogue/pricing/availability propagation to storefront.

### P1 — Premium unified workspace
1. Responsive shell with verified Admin identity, active nav, breadcrumbs, contextual page actions and compact module grouping.
2. Authoritative dashboard with operational, fulfilment and finance signals plus last-refreshed/error states.
3. Shared responsive tables/cards, filters, status labels, forms, confirmations and loading/empty/error states.
4. Mobile-first layout with no horizontal page overflow and reachable action controls.

### P2 — Complete module workflows
1. Shared order/delivery calendar across one-time and subscription flows.
2. Customer detail workspace with own orders/subscriptions/wallet/addresses and support context; never expose passwords/tokens.
3. Catalogue image preview and approved local-asset workflow; preserve order snapshots.
4. Pricing quote preview for single and mixed baskets; safe publish confirmation and clear current/history.
5. Inventory stock, reservations, receipts, adjustments and reconciliation with explicit audit availability.
6. Cohesive COD/refund/wallet finance view preserving expected/recorded/verified/disputed distinctions.
7. Settings only become writable when typed, mapped to actual runtime source, validated, audited and reversible. Unknown/unreviewed keys remain read-only.

## Acceptance criteria
- Every visible control has an authorized, working behavior and a test; unsupported actions are hidden or explicitly read-only.
- Customer-site writes appear in Admin read models; Admin changes propagate to storefront/customer surfaces where policy permits.
- Customer cannot gain Admin access via password reset, client-side role manipulation or direct RPC calls.
- Critical actions remain idempotent, audited and business-rule compliant.
- Exact-head CI passes lint, typecheck, unit, DB/RLS, Admin/customer E2E, mobile/accessibility and performance.
- Hostinger deployment SHA and production health are verified separately.
- No production migration, data mutation, Auth setting, deployment or hosting-source change without separate explicit approval.

## Implementation approach
Start with the control/action inventory and missing E2E coverage, then implement the shared Admin design system and workspace in small reviewable phases. Do not import a third-party dashboard wholesale. Reuse the existing Next.js/Supabase stack and business-specific guarded RPCs; borrow only neutral layout/accessibility patterns.
