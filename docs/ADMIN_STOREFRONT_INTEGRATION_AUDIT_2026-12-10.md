# Admin + Customer Storefront Integration Audit — 2026-12-10

## Audit baseline and limits

- Repository: `saifabedin66/Dairybuy1`
- Audited `main`: `acaab9773dd32589295d8b157799532a52699384`
- Production domain: `https://dairybuy.com`
- Scope: Admin route/navigation/security, Admin read/write modules, customer storefront read models, cart/order/subscription APIs, cache invalidation, current E2E coverage, and Hostinger deployment metadata.
- This is a source-and-CI audit, not a real customer-account browser session or a production database write test. No production database, Auth setting, inventory, order, subscription, or delivery-slot record was changed.

## Executive summary

The current `main` branch already contains a substantial protected Primary Admin workspace and database-backed customer storefront integration. The previous 2026-12-09 audit is stale in several material places: the current workspace has active navigation and breadcrumbs, a consolidated customer detail page, vendor settlements, reports, refunds, and broad E2E coverage.

The main verified integration risks are narrower:
1. The Admin delivery-slot editor still presents finalized delivery windows as editable even though the database constraint rejects any deviation.
2. Public catalogue and milk API responses advertise `s-maxage=15, stale-while-revalidate=60`; Admin cache-tag invalidation clears the Next.js data cache but does not establish immediate purge of any external CDN response cache. Checkout revalidates authoritative prices, so this is a display-freshness risk rather than an order-price authority bypass.
3. Customer activity realtime has a visible connection state, but the current reviewed E2E suite does not prove a live production Realtime subscription.
4. The phase roadmap and migration-manifest documentation contain historical status/count statements that no longer describe the current `main` branch.

## Verified strengths

### Admin access and navigation

- `src/app/admin/layout.tsx` calls server-side `requireAdmin()` before rendering the workspace.
- `src/lib/services/admin-authorization.ts` verifies the authenticated Supabase user, the canonical Primary Admin mailbox, and the database role. The Admin context uses the cookie-scoped server client, not a service-role shortcut.
- Reviewed Admin page routes call `requireAdmin()`; mutation modules use `getAdminContext()` and guarded database RPCs.
- `src/app/admin/AdminNavigation.tsx` derives active state from `usePathname()` and sets `aria-current="page"`. `AdminBreadcrumb` is present.
- All navigation destinations in the current Admin navigation were found in the current source tree.
- The current navigation covers overview, one-time orders, subscription deliveries, reports, refunds, vendor settlements, COD/cash, inventory, customers, catalogue, vendors, service areas, delivery slots, pricing, and settings.

### Customer and operational workspace

- `/admin/customers/[id]` is a consolidated customer workspace. It loads customer-specific order, subscription, wallet transaction, refund-request, and address context with pagination; profile, address, subscription, and refund actions are wired to server actions/RPCs.
- One-time order queue/detail and subscription delivery queue/detail remain distinct operational flows, with guarded state transitions.
- COD collection/closeout, subscription refund review, vendor-change settlement/cash handover, inventory receipt/adjustment/reconciliation, reports, and settings pages exist.
- Settings is intentionally read-only and clearly states that stored `app_settings` values are not necessarily the runtime source of truth.
- Vendor management is explicitly internal-only; there is no seller login or seller portal, matching Dairybuy's centrally managed model.
- Physical inventory actions restrict receipts to active, orderable non-milk SKUs. Centrally supplied milk remains outside physical stock.

### Storefront data and mutation propagation

- `src/lib/services/storefront-server.ts` reads the public catalogue and milk catalogue from Supabase through server-only service-role code, maps results to public-safe projections, and caches public catalogue data for 15 seconds.
- `/api/catalogue` and `/api/vendors/milk` expose the public read models; failures return `503` and `no-store`, rather than silently substituting live static prices.
- Catalogue/vendor/mapping actions share the Admin catalogue mutation path, which records audit events, revalidates Admin/customer paths, and calls `invalidateStorefrontCaches()`.
- Vendor pricing changes use the guarded `set_vendor_price_now` RPC and invalidate the milk/catalogue cache tags plus customer-facing paths.
- Service-area changes revalidate serviceability, account, and checkout paths. Delivery-slot changes revalidate slot, checkout, subscription, and Admin paths.
- Cart validation runs server-side and uses a server-only service-role client for catalogue/pricing validation. The service-role credential is not part of browser code.
- One-time order creation verifies the cookie-authenticated customer and calls the transactional COD RPC. Subscription checkout verifies the customer and calls `create_subscription_checkout`; the current route accepts COD only.
- Checkout/order/subscription APIs return `no-store` for customer-specific data and enforce server-side validation.

### Existing regression coverage

- `e2e/auth.spec.ts`: email signup/confirmation, login/session persistence, protected routes, mobile navigation logout, cart authorization, and customer/Admin role boundaries.
- `e2e/cod-customer-journey.spec.ts` and `e2e/checkout-validation.spec.ts`: customer COD order creation, order history, cancellation, delivery confirmation, address ownership, delivery slots, and live price revalidation.
- `e2e/admin-p2-happy-path.spec.ts`: Primary Admin catalogue metadata update, vendor management, pricing workspace, and order filters.
- `e2e/admin-subscription-deliveries.spec.ts`: subscription queue filters/pagination and dispatch/complete/fail operations.
- `e2e/admin-reports-settings.spec.ts`: reports/exports, read-only settings, and service-area change propagation.
- Database/RLS tests cover the Primary Admin boundary, Admin RPC access, catalogue/vendor price writes, service areas, delivery slots, COD, inventory, subscriptions, refunds, and reporting.

## Confirmed gaps and risks

### A1 — Delivery-slot Admin UI contradicts the locked policy

- `supabase/migrations/20261210132749_finalize_delivery_slot_schedule.sql` installs `delivery_slots_fixed_schedule_check`. It locks the Morning record to 08:00–11:00 with 07:00 order/cancellation cutoffs, and Evening to 17:00–21:00 with 16:00 cutoffs; both records must remain active with their approved labels and IDs.
- The database regression `supabase/tests/database/p2_2_admin_delivery_slot_management.test.sql` proves attempts to change the window, rename, or deactivate a finalized slot are rejected.
- However, `src/app/admin/delivery-slots/DeliverySlotForm.tsx` still renders editable label/time inputs and an active checkbox with a Save button.
- `src/app/admin/delivery-slots/actions.ts` maps every `23514` error to “At least one delivery slot must remain active”, which is misleading when the actual rejection is the fixed-schedule constraint.
- Required remediation: replace the editable form with a read-only schedule view; keep the database constraint as the security boundary; remove or safely retire the now-unneeded mutation path; add a browser assertion that both finalized windows are visible and no edit controls are offered. Do not change either stored slot.

### A2 — Edge cache freshness contract is looser than the application comment

- The public catalogue and milk API routes set `Cache-Control: public, s-maxage=15, stale-while-revalidate=60`.
- The server data cache is tagged and revalidated by Admin mutations, but the reviewed code does not show an external CDN purge/tag integration.
- A CDN may therefore serve a stale public response during the stale-while-revalidate allowance after an Admin price/vendor/catalogue change. This does not override the authoritative checkout RPC, but it can temporarily display an old price or availability state.
- Required remediation: choose and document a bounded customer-visible propagation target; align response headers and cache invalidation with that target; add an integration regression proving a saved Admin price/vendor change reaches the public read model within the agreed bound. Never weaken checkout's authoritative price validation.

### A3 — Realtime customer activity is not covered by a live acceptance test

- `CustomerActivityRealtimeStatus` subscribes to `customer_activity_events` and visibly reports connected/reconnecting/unavailable.
- The reviewed E2E suite tests customer activity and Admin customer pages, but does not prove that a production browser subscription successfully receives a database change.
- Required remediation: verify the table's Realtime publication/RLS setup and add an isolated browser regression for subscribe → insert → Admin refresh. If Realtime is unavailable in the production project, keep the explicit unavailable state rather than presenting stale data as live.

### A4 — Historical planning documentation is stale

- `docs/ADMIN_P0_P8_EXECUTION_PLAN.md` still describes P8 as active on an older branch and includes P6 closeout statements that conflict with the current merged `main` state.
- `docs/PRODUCTION_MIGRATION_MANIFEST.md` contains historical migration counts and production-baseline claims that need reconciliation against the current migration tree and actual project ledger before any production migration decision.
- Required remediation: update these documents from current source/verified project state; do not infer hosted migration parity from repository file count alone.

### A5 — Pending milk-only COD lifecycle work

- PR #65 (`fix/milk-only-cod-order-lifecycle`) contains the P4.7 database fix and SQL/browser regression coverage. Its original E2E failure was a strict-mode selector matching the identical “Selected: 1 L” price text in both cow and buffalo rows, not an order-creation or database assertion failure.
- The test was narrowed to the cow option row in commit `5323739c053741783add2e972f9b6640eb3b3d08`; its new CI run must finish green before review/merge.
- The P4.7 migration is not a production migration approval. Do not apply it to production or modify physical inventory during this work.

### A6 — Obsolete COD checkout PR

- PR #42 proposes `20261209181019_fix_cod_checkout_safe_update.sql`, but current `main` already contains the safe-update correction in `20261209190000_p6_5_cod_checkout_temp_table_safe_update.sql`.
- PR #42 is 25 commits behind current `main` and its migration is not present in the current migration tree. Treat it as superseded; do not merge it or add its duplicate migration.

## Ordered remediation plan

1. Finish PR #65: wait for the corrected E2E and all exact-head checks; review the P4.7 function/migration diff; squash-merge only if all checks pass. Keep production migration separately gated.
2. Correct A1: make Admin delivery slots read-only to reflect the existing database invariant; add E2E coverage; run full CI; review and squash-merge.
3. Correct A2: define the public cache freshness contract and add storefront propagation tests without changing authoritative checkout pricing.
4. Correct A3: verify Realtime publication/RLS and add an isolated live-subscription regression or document the production limitation.
5. Reconcile A4 documentation from current Git history, migrations, and verified project state.
6. Close PR #42 as superseded after confirming the duplicate safe-update migration is already in `main`.
7. Replace the stale 2026-12-09 audit PR #17 with this current source-backed audit; do not merge its old-base document unchanged.

## Production and data safety

- Hostinger's Git auto-deployment is configured for `saifabedin66/Dairybuy1:main`.
- Hostinger deployment of `acaab9773dd32589295d8b157799532a52699384` completed successfully; Next.js build, TypeScript, static page generation, publish, and Node.js restart completed. Runtime logs show Next.js ready.
- The GitHub Production Health Verification run for this commit passed homepage, application/Supabase health, catalogue, and milk-vendor pricing checks, but it completed before the Hostinger publish finished. A post-publish live health verification is still required before calling the deployed version fully smoke-verified.
- No production migration, Supabase Auth setting, order, subscription, stock balance, inventory movement, or delivery-slot row was changed during this audit.
- Keep delivery windows permanently at Morning 08:00–11:00 and Evening 17:00–21:00 (Asia/Kolkata). Keep COD-only payment policy and the centrally managed/no-seller-portal model intact.
