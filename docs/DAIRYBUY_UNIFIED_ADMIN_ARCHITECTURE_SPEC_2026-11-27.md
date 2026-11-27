# Dairybuy — Single Admin Control Plane Architecture

**Status:** Corrected owner requirement — target architecture  
**Decision date:** 2026-11-27  
**Repository:** `aryankhanstudent19-a11y/Dairybuy1`  
**Production domain:** `https://dairybuy.com`  
**Stack:** Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4, Supabase  
**Hosting target:** Hostinger Node.js Web App, Node 22.x

## 1. Non-negotiable product decision

Dairybuy has exactly two application experiences:

1. **Customer website** — public storefront and customer account.
2. **One unified Admin Panel** — one Admin role with full control over the complete Dairybuy operation.

There are no seven staff roles, no permission tiers, no delivery-staff login, no vendor login, no seller portal, no marketplace and no separate operations dashboard. All operational users (if any are added later) are managed internally by the Admin; this specification does not create staff sub-roles.

One Admin role means every authorized Admin has the same application-level capabilities. It does not mean customers can access admin functions. Customer and Admin authorization must remain separate and enforced server-side and in PostgreSQL RLS.

### Two full-control Admin accounts (owner-approved)
The owner has explicitly confirmed **two separate Admin accounts**:
1. **Primary Admin** — the normal day-to-day account.
2. **Emergency Recovery Admin** — a separately secured break-glass account used if the primary account is unavailable or compromised.

Both accounts have exactly the same full Admin permissions, routes, data visibility and operational capabilities. There is still only **one Admin role** and one Admin Panel; “primary” and “emergency recovery” describe account purpose, not separate roles or permission levels. Neither account is a customer account.

Security requirements:
- Create two distinct Supabase Auth identities; never share one login or password between people/accounts.
- Keep admin provisioning private. Never add a public Admin signup route or let a customer-editable profile field grant Admin access.
- Register separate, controlled recovery email addresses and enable MFA/passkeys for both accounts. Keep recovery codes offline in a secure location.
- Store no passwords, MFA secrets, recovery codes or access tokens in source control, app settings, audit logs or this specification. Credentials must be set directly through the secure identity-provider flow.
- Alert both accounts (or a separately controlled security contact) on Admin sign-in, MFA/recovery changes, role grants/revocations and sensitive account changes.
- Test emergency sign-in and recovery periodically without disabling the primary account. Record the test as a safe Admin audit event.
- Require explicit owner approval and a reviewed migration before granting either account Admin access in production. Verify both identities and a successful recovery drill before any role cleanup.
- If one Admin account is compromised, revoke its sessions and credentials independently; the other account remains available for incident response.

For safe transition, existing `owner` and `admin` rows must not be deleted or rewritten blindly. Map the two owner-approved identities to the same effective Admin experience after verifying identity ownership, RLS, grants and recovery. Preserve both tested accounts.

## 2. Application map

| Surface | Route | Access |
|---|---|---|
| Customer storefront | `/` | Public |
| Catalogue and milk | `/products`, `/milk` | Public |
| Customer account | `/account/*` | Authenticated customer; own records only |
| Customer auth | `/login`, `/signup`, `/auth/callback` | Customer auth |
| Admin sign-in | Existing login with safe return URL | Admin only |
| Unified Admin Panel | `/admin` | Admin only |
| Admin modules | `/admin/<module>` | Same Admin role; full access |

Vendors are records in the Admin Panel, not application users. Delivery agents, if the business uses them, are managed by the Admin outside the customer website; they do not get accounts under this design.

## 3. Admin Panel — complete control surface

The Admin Panel is a single control plane with one navigation shell, one Admin identity and one authorization boundary.

### A. Live overview
- Live new customer signups, sign-ins, sign-outs and current/last-seen sessions.
- Customer activity feed with event time, customer, action and related order/subscription/product.
- New orders, order status changes, failed/cancelled orders and payment updates.
- Active subscriptions, starts/ends, daily delivery counts, pauses, skips, vendor changes and cancellations.
- Deliveries due now/today, dispatch status, failures and completion.
- Low-stock, out-of-stock, stock receipts and stock adjustments.
- Payment due/received/failed/refunded and COD collected/handed over/reconciled.
- Realtime connection status and a clear “last refreshed” fallback.

### B. Customers and authentication activity
Customer list/search/detail should show:
- Customer ID, name, verified email/phone where available, signup time and account state.
- Auth events: signup, successful/failed sign-in where available, sign-out, token refresh/revocation, password reset and email verification.
- Current session presence/last seen, device/browser user-agent summary and IP only where legitimately available and needed.
- Customer addresses and service area.
- Customer activity timeline: product viewed (if tracking is enabled), cart item added/removed, vendor selected, checkout started, order placed, payment event, subscription created/changed, delivery outcome.
- Complete customer order and subscription history.
- Admin actions: view customer, deactivate/ban/unban where supported and safe, support notes, inspect orders/subscriptions. Never reveal or retrieve customer passwords or raw auth tokens.

### C. Product, catalogue and pricing
- Create/edit/archive products, categories, variants, pack sizes, images, descriptions, active/orderable state and display order.
- Manage milk types, approved vendor options and vendor-product mapping.
- Manage current and scheduled vendor rates, effective dates and subscription rates.
- Preview customer-facing price before publish.
- Validate the approved price formula and delivery-fee policy on the server/database; keep price snapshots immutable for existing orders.
- Bulk CSV import/export only with schema validation, preview, duplicate detection and rollback-safe writes.

### D. Vendor management (internal only)
- Vendor records, contact details, vendor type, approval and ordering-enabled state.
- Vendor product/milk type mapping and current/historical rates.
- Procurement/collection records and internal notes.
- Vendor selection history attached to each order/subscription line.
- No vendor credentials, vendor-facing dashboard or self-service API.

### E. Orders and cart visibility
- All one-time orders with customer, timestamp, order number, products, quantities, variants, selected vendor, delivery address snapshot, service area, delivery slot, totals and payment status.
- Cart/checkout visibility where legally and technically appropriate; never expose another customer's cart to customers.
- Filters for date, customer, status, payment, delivery slot and area.
- Admin actions: validate, confirm, process, cancel according to policy, add internal note, manage fulfilment and view immutable status history.
- Preserve transactional/idempotent order creation and authoritative database pricing.

### F. Subscriptions
- Customer, plan (7/30 days), products, quantities, vendor per milk item, start/end date, amount per delivery, payment mode/status and lifecycle.
- Daily delivery calendar and generated delivery queue.
- Pause, resume, skip, cancel, change future vendor, edit allowed future delivery details and view lifecycle history.
- Admin can set the next eligible delivery date and delivery slot subject to business cutoffs.
- Prevent duplicate daily deliveries with idempotent database scheduler logic.

### G. Delivery operations
- One-time and subscription deliveries in one operational calendar/queue.
- Delivery slot and service-area configuration; delivery cutoffs and cancellation deadlines.
- Internal delivery assignments and route/run sheets.
- Mark dispatched, delivered, failed, skipped or rescheduled through guarded database operations.
- Store timestamp, actor, reason and proof/reference where supported.
- Delivery completion must not automatically mark a COD payment as collected or reconciled.

### H. Payments and accounts
- Payment attempts, gateway order/payment IDs, status, amount, method, timestamp and linked order/subscription.
- COD expected, collected, handed over, variance and reconciliation status.
- Refund requests/status and gateway reference.
- Payment webhook event processing state and failure visibility.
- Admin can manage payment configuration and operations, but cannot manually fabricate a successful gateway payment. Verify signed webhooks and provider status server-side.
- Keep order status, delivery status, payment status, COD collection and cash handover as separate state machines.

### I. Inventory and settings
- Stock by SKU/service area, available/reserved/safety stock.
- Vendor receipts, unit cost, spoilage, damage, stocktake, movement ledger and low-stock alerts.
- Delivery areas, pincodes, slots, cutoff rules, subscription settings, offer configuration, catalogue visibility, notifications, homepage banners and operational settings.
- All stock mutations through existing guarded RPCs; no direct client-side table writes.

### J. Reports, audit and system health
- Sales/order/subscription/product/vendor/stock/delivery/COD/refund reports.
- CSV exports with explicit filters and access checks.
- Admin action audit trail: actor, action, entity, before/after safe values, time, request ID.
- Auth activity and customer activity are separate but correlated.
- Scheduler execution history, failed jobs, retry state, API health, database errors, Realtime status and recent security alerts.

## 4. Live activity architecture

“Live” must be based on persisted events and a realtime signal, not a dashboard that simply refreshes occasionally.

### Event sources
1. **Supabase Auth audit logs** — source for signup/sign-in/sign-out/token/password events. Supabase documents Auth audit events and the optional Postgres storage table `auth.audit_log_entries`. The current Dev and Production projects both contain this table, but the read-only query returned zero rows in the database; verify the Auth > Audit Logs setting and external Auth logs before assuming events are being stored in Postgres.
2. **Application activity events** — append-only customer event records for actions not covered by Auth (product view if enabled, add/remove cart, vendor selection, checkout start, subscription lifecycle and other customer UI actions).
3. **Business tables and history** — orders/order_items/order_status_history, subscriptions/subscription_items/subscription_lifecycle_events, subscription_deliveries, payments/refunds, inventory receipts and stock adjustments remain the source of truth for commerce/operations.
4. **Admin audit events** — existing `public.audit_logs` is the intended foundation for sensitive Admin mutations. It currently exists in both hosted databases but had zero rows at audit time.

### Realtime delivery
- Use Supabase Realtime for live Admin updates. The Admin browser connects directly to Supabase Realtime using its authenticated session; do not build a custom WebSocket server on Hostinger.
- Current read-only inspection found no tables in the `supabase_realtime` publication in either hosted Dev or Production. Tables must be explicitly enabled and RLS/SELECT access tested before subscriptions can receive changes.
- Prefer private Realtime Broadcast for filtered, minimized event payloads as the event volume grows. Postgres Changes is acceptable for an initial low-volume implementation with narrow table/column subscriptions.
- Realtime messages are a notification, not the authoritative record. On reconnect or missed event, re-fetch current database state.
- Use Supabase Presence or a heartbeat/last-seen record for approximate “online now”. Browser/tab close cannot reliably guarantee an explicit logout event. Show “last seen” or “session expired/unknown” instead of inventing a logout timestamp.
- Customer activity tracking must be disclosed in the privacy notice. Do not collect passwords, access tokens, full payment credentials, unnecessary precise location or excessive browsing data.

### Minimum event contract
Each event should contain: immutable event ID, customer ID (nullable for anonymous activity), event name, occurred-at UTC timestamp, entity type/ID, safe structured metadata, session/correlation ID, and optional coarse user-agent/device fields. Avoid duplicate sensitive fields already stored in the business tables.

## 5. Current repository implementation audit

The following is verified from the current GitHub `main` source and hosted Supabase inspection on 2026-11-27.

### Present in source
- Next.js 16 App Router, React 19, TypeScript, Tailwind 4, Supabase SSR/Auth, Vitest and Playwright.
- Customer signup, sign-in, sign-out server actions and auth callback exist.
- `/admin` landing page exists and shows three counts: open one-time orders, upcoming subscription deliveries and failed subscription deliveries.
- `/admin/orders` queue exists with date/slot/area/status filters and pagination; order detail/status transition actions use a guarded database RPC.
- `/admin/subscription-deliveries` queue exists (currently capped at 100 rows) with detail and guarded dispatch/complete/fail actions.
- `/admin/inventory` exists for physical non-milk inventory, vendor receipts and audited adjustments.
- Admin authorization in application code currently accepts `owner` or `admin`. Legacy `manager` and `operations_staff` values are not effective staff access.
- Existing schema includes customers/profiles, roles, products/categories/variants/images, vendors/vendor products/vendor prices, carts/cart items, orders/items/history, subscriptions/items/deliveries/lifecycle events, payments/refunds/webhook events, inventory, COD collections/handovers, app settings and audit logs.
- A protected subscription-delivery generation endpoint exists at `/api/cron/subscription-deliveries`; it checks `Authorization: Bearer <CRON_SECRET>` and invokes the idempotent generator RPC.

### Not present as complete Admin features
- No complete live customer activity dashboard or session timeline.
- No Admin customer directory/detail workspace.
- No complete product/category/variant CRUD interface.
- No complete vendor profile/rate management interface.
- No unified order + subscription + delivery operational workspace.
- No complete payment/refund/COD reconciliation UI.
- No full settings, reports, audit-log viewer or scheduler-monitoring UI.
- No configured Supabase Realtime publication tables in either hosted environment at audit time.
- No end-to-end test proving a customer event appears live in the Admin Panel.

### Important code-level observations
- Current sign-in and sign-up actions do not write a customer activity event to `public.audit_logs`; sign-out simply calls Supabase `signOut()`.
- `public.audit_logs` and `auth.audit_log_entries` both exist in Dev and Production; both had zero rows at inspection time. Auth Audit Logs may still be visible in Supabase external log storage; verify the dashboard setting.
- The current `auth/callback/route.ts` hardcodes `https://dairybuy.com` for production redirects unless Playwright is active, instead of consistently preferring the configured `NEXT_PUBLIC_SITE_URL`. This can break staging callback verification; fix and test it before Hostinger staging.
- Current product/vendor write policies reference `has_staff_permission(...)`, while `staff_permissions` had zero rows in both hosted databases. A single Admin full-control design must reconcile these policies with the Admin-only authorization helper; do not assume the UI's owner/admin check automatically grants every database mutation.
- Hosted Dev and Production have the same public table names in the read-only comparison and each reports 66 migration versions. This is encouraging but does not prove full SQL/function/grant/trigger/schema parity.
- The Supabase Security Advisor returned matching findings in Dev and Production: 9 RLS-enabled tables without policies; 3 authenticated-executable SECURITY DEFINER wrappers (`create_cod_order`, `cancel_customer_cod_order`, `transition_one_time_cod_order`); and leaked-password protection disabled. The three wrappers delegate to private functions and set an empty search_path, but grants and inner authorization still need review. Do not blindly revoke them.
- Both hosted projects have zero rows in the inspected orders, subscriptions, subscription-delivery, payments, refunds and inventory-receipt tables at audit time. Do not treat the app as live-commerce verified based on schema alone.

## 6. One-Admin authorization and security

### Application identity
- Two effective user classes only: `customer` and `admin`.
- Two owner-approved Admin identities: Primary Admin and Emergency Recovery Admin. Both receive the exact same full-control Admin role; account purpose does not create a second role or permission tier.
- Both identities require independent MFA, separate recovery channels, private provisioning, sign-in/security alerts and tested session revocation/recovery.
- No permissions table or role matrix in the Admin UI.
- Existing owner/admin legacy rows are preserved during transition. Normalize the application UI to one “Admin” identity only after verifying all admin access and recovery.
- Admin account creation/role assignment is private and owner-controlled; never expose admin signup publicly.
- Every customer remains customer-only, regardless of editable profile metadata.

### Security controls
1. Admin routes, Server Actions, API handlers and RPCs must verify the current user server-side using Supabase `auth.getUser()`.
2. Every Admin database operation must be authorized by RLS or a narrowly scoped private RPC. Do not rely on navigation hiding or client-side role state.
3. Keep service-role/secret keys server-only. Never expose them in `NEXT_PUBLIC_*`, browser bundles, HTML, logs or error messages.
4. Enable MFA for Admin accounts; use a strong unique password, leaked-password protection, verified email and login rate limits.
5. Use secure, HTTP-only, same-site cookies through Supabase SSR; test session refresh, sign-out, expiry and revoked sessions.
6. Add audit logging to every sensitive Admin mutation, including before/after safe values and request ID.
7. Use idempotency keys for checkout, payment webhooks, stock receipts, scheduler generation and retryable Admin actions.
8. Validate all user input server-side; enforce integer paise amounts, allowed state transitions and database-authoritative price calculations.
9. Keep RLS on every exposed table. For the nine tables with no policies, inspect grants and RPC access; add least-privilege policies or move truly service-only tables out of exposed schemas. Do not add blanket `USING (true)` policies.
10. Review SECURITY DEFINER functions: fixed search_path, explicit schema-qualified references, minimal EXECUTE grants, caller/ownership validation and regression tests.
11. Protect payment webhooks with signature verification, replay/idempotency checks and event processing logs.
12. Add CSP/security headers, CSRF/origin checks for cookie-authenticated mutations, rate limits, request size limits, safe error messages and dependency scanning.
13. Minimize personal data in logs and Realtime payloads; define retention/deletion policy and publish a clear privacy notice for activity monitoring.
14. Take backups and test restore before production schema changes or domain cutover.

## 7. Performance and mobile usability

- Use server-rendered initial Admin data with bounded pagination; do not fetch every customer/order row into the browser.
- Add indexes only for measured filter/sort/query paths; review query plans and avoid N+1 queries.
- Use targeted realtime topics and compact payloads; debounce search and batch related reads.
- Use optimistic UI only when a mutation is safely reversible/idempotent; always reconcile with the database response.
- Use skeletons, empty states, retry states, clear toasts and visible save/refresh timestamps.
- Mobile-first Admin layout: compact sidebar/drawer, readable order/customer cards, sticky primary actions, large touch targets and no horizontally overflowing critical workflows.
- Test on real Android Chrome, throttled mobile network, 100 concurrent connections in isolated CI and realistic Hostinger staging traffic.
- Do not assume a GitHub Actions 100-connection benchmark proves Hostinger production capacity.

## 8. Hostinger deployment plan

### Verified current application configuration
- `.nvmrc` is Node `22`.
- `next.config.mjs` uses standard Next.js server output (no standalone setting).
- `package.json` scripts are `npm run build` = `next build --webpack` and `npm run start` = `next start -H 0.0.0.0`.
- Use the repository root as the app root; do not deploy the separate `integrations/appdeploy-operations-dashboard` app.

### Hostinger setup
1. In hPanel choose Create site → Web App and connect the private GitHub repository `aryankhanstudent19-a11y/Dairybuy1`.
2. Select the canonical `main` branch only after the full app, required fixes and CI checks are confirmed on that branch.
3. Select Next.js framework preset, Node 22, npm and repository root. Review Hostinger's detected build/output/entry settings against the actual scripts above; do not enable standalone output unless the start process is deliberately changed to the standalone server.
4. Add the correct staging Supabase URL and publishable/anon key, server-only secret/service-role key, `NEXT_PUBLIC_SITE_URL` for the staging host and `CRON_SECRET`. Never paste production secrets into a preview deployment.
5. Deploy to a temporary/staging domain. Verify build logs, runtime logs, `/api/health`, auth callback, catalogue/prices, cart, checkout/COD, subscriptions, admin routes, images and mobile behavior.
6. Configure Hostinger Node.js Cron to call the existing protected endpoint with `Authorization: Bearer <CRON_SECRET>`. Hostinger Node.js cron jobs run in UTC, so convert the intended Kolkata schedule to UTC; test the route manually first and inspect cron output. The route itself calculates the business date in Asia/Kolkata.
7. Hostinger's current Web/Cloud Node.js docs state: request timeout 120 seconds; Business/Unlimited NPROC 120 and entry process limit 60; a Next.js app can use about 10–11 threads; no inbound WebSocket server, always-running worker, custom ports, Docker or self-hosted Redis. Supabase Realtime is an external managed service; the browser connects to Supabase, not to a WebSocket server hosted by this app.
8. Monitor process/memory/CPU and Supabase connections. Move to VPS only if measured scale requires persistent workers, Redis, custom services or more process control.
9. Before moving `dairybuy.com`, back up the current website and DNS zone, preserve MX/email records, test SSL and apex/www redirects, keep a rollback route, then obtain owner approval for cutover.

### Current Hostinger cron constraints
Hostinger's Node.js cron docs state jobs run in UTC, stop after 30 minutes and do not inherit the app's environment variables automatically. When calling the protected HTTP route with curl, pass the Authorization header explicitly; this route uses the existing app runtime environment and secret. Do not expose the secret in a public URL or logs.

## 9. Delivery, subscription and financial rules

- Preserve current database-authoritative prices and immutable order snapshots.
- Preserve the approved delivery windows from the current policy migration only after verifying production: Morning 08:00–11:00, Evening 17:00–21:00; cancellation deadlines 07:00 and 16:00 Asia/Kolkata.
- Admin changes to delivery slots/cutoffs must be validated against existing orders and subscriptions.
- Subscription scheduler remains idempotent and protected; one generated delivery per eligible subscription/date.
- Payment status, COD collection, cash handover and delivery completion remain separate.
- No manual “paid” switch without verified gateway event or documented COD collection/reconciliation.

## 10. Implementation phases and acceptance gates

### Phase 0 — Correct architecture source
- Replace the previous seven-role draft specification with this single-Admin architecture.
- Keep one Admin role and customer accounts only.
- Do not merge the previous seven-role architecture unchanged.

### Phase 1 — Canonical source + baseline
- Audit every PR and reconcile main/import branch divergence.
- Confirm main contains the full customer app and admin foundation.
- Fix staging auth callback origin.
- Record lint, typecheck, unit, build, pgTAP/RLS, Playwright and load-test baselines.

**Exit:** canonical main is deployable and CI green.

### Phase 2 — One-Admin security and customer activity
- Provision and verify the Primary Admin and Emergency Recovery Admin as separate identities with identical full-control access; test recovery before removing legacy role mappings.
- Reconcile owner/admin legacy identities into one effective Admin access model without lockout.
- Fix all nine RLS-no-policy findings with least privilege.
- Review the three SECURITY DEFINER wrappers and their private implementations/grants.
- Enable and verify Auth audit-log storage.
- Add append-only customer activity events and explicit login/logout instrumentation.
- Enable secured Realtime publication/broadcast and admin-only subscriptions.
- Add customer directory, detail and activity timeline.

**Exit:** admin can see verified customer/auth activity and all sensitive records are protected.

### Phase 3 — Unified Admin shell and complete commerce control
- Integrate existing order, subscription-delivery and inventory pages.
- Add customer, product, variant, vendor, vendor-price and category management.
- Add delivery calendar, assignments, dispatch, failure/reschedule and settings.
- Add payments, COD reconciliation, refunds, audit log and system health.
- Use one Admin navigation, no sub-roles.

**Exit:** all business operations are controllable from the single Admin Panel.

### Phase 4 — Regression and staging
- Test signup/login/logout, session expiry/revocation and customer activity feed.
- Test order/subscription lifecycle, selected vendor/product snapshots, delivery, COD, payment/refund and inventory.
- Test admin/customer access boundaries and direct API/RPC invocation.
- Test Realtime reconnect and missed-event refetch.
- Run mobile Playwright, real Android QA, performance and staging load tests.

**Exit:** no unresolved critical/high security issue; all required checks green.

### Phase 5 — Hostinger production
- Deploy staging first and verify runtime, environment and cron.
- Back up existing domain/site and preserve email/DNS.
- Verify production Supabase schema/functions/grants/migration parity and secrets.
- Obtain owner approval for production migration and domain cutover.
- Cut over, smoke test, monitor first live orders and retain rollback.

**Exit:** live customer and Admin workflows verified on dairybuy.com.

## 11. Acceptance checklist

- [ ] Customer can register, verify, log in and log out.
- [ ] Admin can see signup/sign-in/sign-out events with timestamps where Auth records them.
- [ ] Admin can see current/last-seen presence without inventing logout events for abruptly closed tabs.
- [ ] Admin can inspect each customer's orders, products, selected vendors and order timestamps.
- [ ] Admin can inspect each customer's subscriptions, chosen vendors, daily schedule and lifecycle history.
- [ ] Admin can manage catalogue, prices, vendors and stock.
- [ ] Admin can manage delivery slots, delivery queue and outcomes.
- [ ] Admin can inspect payment events and reconcile COD without falsifying payment state.
- [ ] Primary Admin and Emergency Recovery Admin are separate identities with identical full-control permissions.
- [ ] Both Admin accounts have MFA, separate recovery channels, security alerts and a successful recovery drill.
- [ ] Admin actions are audited; customers cannot read another customer's data.
- [ ] Realtime events are authenticated, minimized and recoverable through refetch.
- [ ] Hostinger staging build, health, auth, cron, SSL, load and mobile checks pass.
- [ ] Production cutover has backup, rollback and explicit owner approval.

## 12. Explicit non-goals

- No seven-role staff matrix, role-specific dashboards or per-module staff permissions.
- No vendor login or vendor app.
- No second admin application or separate admin subdomain.
- No direct browser access to Supabase service-role key.
- No unbounded customer surveillance, password visibility or raw payment credential storage.
- No blind hosted migration, fabricated business data or unapproved DNS cutover.

**Implementation rule:** This is the target architecture, not a claim that all features already exist. Re-check current `main` and live database state before every implementation phase.
