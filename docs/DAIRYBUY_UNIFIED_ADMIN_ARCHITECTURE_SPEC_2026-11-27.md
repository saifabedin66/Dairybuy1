# Dairybuy Unified Customer + Admin Architecture Specification

**Status:** Architecture locked — implementation specification  
**Decision date:** 2026-11-27  
**Canonical repository:** `aryankhanstudent19-a11y/Dairybuy1`  
**Production domain:** `https://dairybuy.com`  
**Runtime target:** Hostinger Node.js Web App, Node 22.x  
**Application:** Next.js App Router, React 19, TypeScript, Tailwind CSS 4, Supabase

## 1. Locked product decisions

These are approved product/architecture decisions and should not be changed without an explicit owner decision:

1. One Next.js application and one production domain.
2. Customer storefront at `/`; protected staff/admin portal at `/admin`.
3. Staff portal is one unified dashboard with a shared navigation shell. Navigation and data/actions are permission-filtered by the signed-in staff member's role and scope; do not build seven separate applications/dashboards.
4. Admin/staff portal must work on mobile and desktop.
5. Vendors are managed internally. Vendors do not receive login accounts, a vendor portal, or a seller app.
6. Delivery staff are internal staff and use the same portal, with a simplified role-filtered delivery workspace.
7. Supabase remains the authentication, database, RLS and transactional business-rule authority.
8. Hostinger is the intended production hosting target. Use a staging/temporary domain first; do not cut over the live domain until release gates and owner approval are satisfied.

## 2. URL and application map

| Surface | URL | Access |
|---|---|---|
| Customer storefront | `/` | Public |
| Product catalogue | `/products`, `/milk` | Public |
| Customer account | `/account/*` | Authenticated customer, ownership-scoped |
| Staff sign-in | Existing auth route, with safe return URL | Authenticated staff |
| Unified staff dashboard | `/admin` | Active authorized staff only |
| One-time orders | `/admin/orders` | Permission: orders.read / orders.manage |
| Subscription deliveries | `/admin/subscription-deliveries` | Permission: deliveries.read / deliveries.manage |
| Inventory | `/admin/inventory` | Permission: inventory.read / inventory.manage |
| Future modules | `/admin/<module>` | Explicit module permission and record scope |

Unknown or unauthorized users must not see protected data. An authenticated customer without staff permission is redirected to the customer account (or receives a consistent 403 for APIs). Do not rely on hiding navigation links as authorization.

## 3. Staff roles and intended access

The following seven business roles are approved. They are product roles, not an assertion that the current database already supports them. Before implementation, inspect the actual role schema, enum/check constraints, RLS policies, helper functions and server authorization service. Introduce a forward-only migration and coordinated server-side permission changes only after that audit. Preserve existing owner/admin access safely during transition; do not silently rename or demote existing users.

| Role | Intended capabilities | Explicit restrictions |
|---|---|---|
| Super Admin | Full operational, configuration, staff, security and reporting access; assign/revoke staff roles | High-risk actions require confirmation, audit event and re-authentication where appropriate |
| Operations Manager | Orders, subscriptions, delivery planning/dispatch, operational exceptions and service-area operations | No role/security configuration; no unrestricted finance or destructive catalogue controls |
| Inventory Manager | Product availability, physical stock, receipts, spoilage/damage/stocktake and stock ledger | No payment/refund execution, role management or security settings |
| Delivery Staff | Assigned delivery runs/orders, minimum necessary customer/address/contact details, delivery outcomes and proof/notes | Assigned records only; no global customer search, pricing edits, cash reconciliation or staff management |
| Vendor Manager | Internal vendor records, approval/status, milk collection, procurement records and vendor-rate workflows | Vendors have no credentials; no unrestricted customer finance or role management |
| Customer Support | Customer lookup, order/subscription read, support notes and narrowly approved assistance actions | No direct stock mutation, role management, payment settlement or arbitrary refund approval |
| Accountant | Payment/COD records, cash handover, reconciliation, refunds according to approval policy and financial reports | No product/inventory mutation, delivery assignment or role/security administration |

### Permission model

Implement permissions as explicit capabilities, not scattered role-name conditionals. Suggested capability namespaces:

- `dashboard.read`
- `orders.read`, `orders.manage`, `orders.cancel`
- `subscriptions.read`, `subscriptions.manage`
- `deliveries.read`, `deliveries.assign`, `deliveries.update_assigned`
- `products.read`, `products.manage`, `prices.read`, `prices.manage`
- `inventory.read`, `inventory.receive`, `inventory.adjust`
- `vendors.read`, `vendors.manage`, `procurement.manage`
- `customers.read`, `customers.support`
- `payments.read`, `cod.reconcile`, `refunds.request`, `refunds.approve`
- `staff.read`, `staff.roles.manage`
- `reports.read`, `settings.manage`, `audit.read`

The matrix above is a starting policy contract. Final capability grants must be encoded in a reviewed, testable role-permission matrix. Separate sensitive capabilities (refund approval, price changes, role assignment, manual stock adjustment) from ordinary read access. For high-risk actions, use maker/checker approval where operationally appropriate; a person must not approve their own sensitive request if a two-person rule is configured.

### Record scope

- Super Admin: all permitted business records.
- Operations Manager: assigned service areas and operational records.
- Inventory Manager: assigned service areas and inventory records.
- Delivery Staff: only assigned delivery runs/records and the minimum data needed to complete them.
- Vendor Manager: internal vendor and procurement records for authorized service areas.
- Customer Support: customer/order records required for support, with sensitive fields minimized.
- Accountant: financial records and reconciliation scopes; customer personal data minimized.

The database must enforce scope. A UI filter or route parameter is not a security boundary.

## 4. Unified dashboard UX

Use one responsive admin shell:

- Desktop: collapsible left sidebar, top bar, page content, account/role indicator.
- Mobile: compact top bar and accessible drawer/bottom navigation; tables become readable cards or horizontally scrollable data grids with deliberate labels.
- Shared components: page header, breadcrumbs, date/slot/service-area filters, search, status badges, empty/loading/error states, confirmation dialogs and audit context.
- The same URL structure and capability model apply on mobile and desktop.
- Sidebar items are generated from the current permission set. Direct URL/API access is still independently authorized.
- Show the signed-in user's name, active role, authorized service-area scope and a clear logout action.
- Never display a control that appears actionable when the user's capability is absent.

### Dashboard home

At `/admin`, show role-appropriate operational KPIs and work queues. Examples: open orders, deliveries due today, failed deliveries, low-stock alerts, pending vendor receipts, un reconciled COD handovers and refund approvals. Only query metrics the current role may read; do not leak global totals to restricted staff. Every metric links to a permission-checked module.

## 5. Module scope and rollout order

### Existing workflows to preserve and integrate

- One-time COD order queue and detail/actions: `/admin/orders`, `/admin/orders/[id]`.
- Subscription delivery queue and detail/actions: `/admin/subscription-deliveries`, `/admin/subscription-deliveries/[id]`.
- Physical inventory receiving/adjustments: `/admin/inventory` where present on canonical main.
- Existing cookie-based Supabase session, server-side authorization helpers, guarded database RPCs and audit patterns.

Do not duplicate transactional business logic in new server actions. Reuse existing validated RPCs and service functions after confirming their current contracts.

### Planned modules

1. Dashboard and operational alerts.
2. Orders and order exceptions.
3. Subscription lifecycle and delivery schedule.
4. Delivery runs, assignment, route sheets and delivery outcomes.
5. Products, categories, variants and price governance.
6. Inventory ledger, receiving, reservations, spoilage, damage and stocktake.
7. Internal vendor management, milk collection and procurement.
8. Customer lookup and support workspace.
9. Staff directory, role assignment and service-area scope.
10. Payments, COD collection/handover/reconciliation and refunds.
11. Reports, exports and operational analytics.
12. Notifications, system settings, scheduler health and audit log.

Vendors remain internal records; do not create vendor authentication, vendor-facing routes, seller onboarding, seller catalogues or vendor self-service features under this specification.

### Financial controls

- Delivery completion is not proof that COD cash was handed over or reconciled.
- Keep payment state, delivery state, cash collection and cash handover distinct.
- Refunds and manual financial adjustments must use transactional, idempotent backend operations and audit events.
- Accountant read access does not automatically grant refund approval.
- Never allow a client-submitted price, amount, role, owner ID or payment status to override database-authoritative values.

## 6. Authentication, authorization and security requirements

1. Use the existing Supabase SSR cookie session and server-side `auth.getUser()` verification.
2. Every protected page, server action, route handler and database mutation must check authenticated identity, active staff membership, capability and record scope server-side.
3. Supabase RLS is mandatory defense in depth. Add positive and negative tests for every new staff role and sensitive table/RPC.
4. Do not treat `proxy.ts` or middleware redirects as authorization.
5. Do not trust role/capability values supplied by the browser. Resolve them from trusted server/database state.
6. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only. Never expose it in `NEXT_PUBLIC_*`, client bundles, logs or error messages.
7. Prefer user-scoped Supabase clients for staff operations; use service role only for explicitly trusted server-only jobs that require it, with narrow input validation and audit.
8. Restrict staff invitation and role assignment to Super Admin; prevent privilege escalation and self-assignment.
9. Add rate limits and safe error handling to login, sensitive actions and public APIs.
10. Record actor, action, target, timestamp, request/correlation ID and safe before/after metadata for sensitive changes. Never log secrets or unnecessary personal data.
11. Require explicit confirmation for destructive or financial operations; use idempotency keys for retryable mutations.
12. Test customer-denied access, unauthenticated access, role escalation, cross-service-area access, direct API calls and concurrent mutation races.

## 7. Data model and migration strategy

Do not assume the current `user_roles` model can represent the seven roles. Audit current schema and all consumers first. Then propose the smallest forward-only change, such as a role/capability mapping table plus staff membership/service-area scope, or an equivalent design consistent with the existing schema.

Requirements:

- Preserve existing owner/admin accounts and access during migration.
- Seed only role definitions/capability mappings, never fabricated staff, vendors, stock, prices, payments or customer data.
- Ensure role revocation takes effect promptly for page, API and database access.
- Add unique constraints and foreign keys for staff membership and scope.
- Ensure RLS policies and SECURITY DEFINER functions have explicit grants, fixed search paths where appropriate and reviewed execution rights.
- Do not apply hosted migrations until source-to-hosted schema/function/grant parity, backup, rollback and isolated full-chain replay are documented and approved.
- Keep migration history repairs separate from schema/business-data migrations.

## 8. Customer experience and business-rule preservation

The admin expansion must not regress the customer storefront or change approved commerce rules. Preserve database-authoritative catalogue prices, cart validation, COD order creation, customer ownership checks, subscriptions, pause/skip/cancel, delivery scheduling, service-area validation and delivery cutoffs.

The latest reviewed delivery-policy PR specifies Morning 08:00–11:00 and Evening 17:00–21:00, with cancellation deadlines 07:00 and 16:00 in Asia/Kolkata. Confirm the current approved production contract during environment reconciliation; do not infer or overwrite hosted policy from this document alone.

## 9. Hostinger deployment architecture

- One Next.js app serves both customer and staff interfaces on the same domain.
- Node.js 22.x is required by `.nvmrc` and package engine.
- Verify the actual `next.config` output mode and the matching Hostinger build/start commands. If standalone output is enabled, use its generated server entry; otherwise use the compatible Next.js start command. Do not mix the two modes.
- Configure all Supabase URL/public key/server service key, `NEXT_PUBLIC_SITE_URL` and `CRON_SECRET` as Hostinger environment variables. Use the staging site URL for staging auth callbacks.
- Hostinger web/cloud Node hosting does not provide a persistent background worker. Invoke the protected subscription scheduler endpoint through Hostinger Cron with the secret header; implement monitoring, idempotency and retry safety.
- First deploy to a temporary/staging domain. Verify domain currently hosted content, take a backup, preserve DNS MX/email records, and do not overwrite the live site during initial validation.
- Test SSL, apex/www redirects, auth callback URLs, image/static assets, health endpoint, cache behavior, API latency, cron and database connectivity.
- Do not cut over `dairybuy.com` until staging acceptance, backup/rollback and owner approval.

## 10. Implementation phases and acceptance gates

### Phase A — Canonical source and baseline audit
- Confirm full application and workflows exist on `main`; do not assume an import branch is deployable.
- Review all open/merged PRs, current route tree, auth helpers, role schema, RLS, RPCs and migrations.
- Record baseline lint, typecheck, unit, build, database/RBAC and Playwright results.
- Resolve any branch divergence safely; never force-push or replace main without review.

**Exit:** canonical main is unambiguous, reproducible and CI green.

### Phase B — Authorization foundation
- Design role/capability/scope matrix against the actual schema.
- Add forward-only schema changes only if required.
- Implement shared server-side authorization helpers and route/action guards.
- Add role matrix tests, RLS tests, escalation/negative tests and audit events.

**Exit:** every approved role is least-privilege and server/database enforced; customer and unauthorized staff are denied.

### Phase C — Unified shell and dashboard
- Build responsive `/admin` shell and permission-filtered navigation.
- Add role-aware dashboard KPIs and empty/error/loading states.
- Preserve and integrate existing order, subscription-delivery and inventory workflows.

**Exit:** all roles land on the same dashboard shell with only authorized modules and metrics.

### Phase D — Operational modules
- Complete orders/subscriptions/delivery workflows.
- Complete product/pricing, inventory and internal vendor/procurement workflows.
- Complete customer support and staff administration.
- Complete COD/accounting/refund controls, reports and audit views.

**Exit:** module-specific tests, auditability and authorization are green before enabling each module.

### Phase E — Full regression and staging
- Lint, typecheck, unit tests, production build.
- Disposable local Supabase migration-chain replay and pgTAP/RLS/RPC tests.
- Playwright journeys for all seven roles, customer journeys, mobile viewport, unauthorized direct routes/API and concurrent mutations.
- Verify existing product prices, delivery policies, cart, COD, subscriptions, scheduler and customer account.
- Load test at agreed concurrency and latency/error budgets; inspect Hostinger CPU/RAM/process/DB connections on staging.

**Exit:** no critical/high security findings, all required checks green, staging stable.

### Phase F — Hostinger production cutover
- Backup current website/files and DNS zone; preserve email/MX records.
- Verify production Supabase parity and environment variables.
- Obtain explicit owner approval for live domain cutover and any production migration.
- Deploy, verify SSL/redirects/health/auth/checkout/admin/cron, monitor and retain rollback route.

**Exit:** production health and first customer/staff journeys verified on `dairybuy.com`.

## 11. Required test matrix

| Actor | Must pass | Must be denied |
|---|---|---|
| Anonymous visitor | Public storefront/catalogue | All admin pages and private APIs |
| Customer | Own account, cart, orders and subscriptions | Admin dashboard, other customers' records, staff APIs |
| Super Admin | All approved modules and staff role control | Unlogged/unaudited sensitive changes |
| Operations Manager | Operational order/subscription/delivery scope | Staff role/security and unrestricted finance |
| Inventory Manager | Inventory and authorized product availability | Refunds, payments, staff administration |
| Delivery Staff | Assigned delivery records and allowed outcomes | Unassigned deliveries, global customer search, finance/admin |
| Vendor Manager | Internal vendor, collection and procurement | Vendor login portal; unrelated finance/security |
| Customer Support | Scoped customer/order support | Direct inventory, payment settlement, role assignment |
| Accountant | Authorized finance/COD/refund/report views | Inventory mutation, delivery assignment, role/security |

Include tests for direct URL access, direct server-action/API invocation, cross-area identifiers, stale/revoked sessions, role changes, concurrent idempotent submissions and safe audit logging.

## 12. Explicit non-goals

- No separate admin subdomain or second deployed app.
- No vendor login, vendor app or marketplace/seller portal.
- No seven separate dashboards or duplicated auth systems.
- No blind production migration, stock seeding, price mutation or DNS cutover.
- No claim that a role/module is complete until code, database policy and tests prove it.

## 13. Current repository observations (baseline, must re-verify before implementation)

At the time this specification was prepared, repository README described the admin routes as partial operations surfaces and listed existing order/subscription-delivery routes. The current `main` branch also contains an `/admin` landing page and an inventory module, but its access policy is still owner/admin-oriented. The README/roadmap and current source must be reconciled; this specification does not mark the seven-role RBAC or full admin module suite as implemented.

The repository's PR history records a guarded production migration-history reconciliation (PR #14) and an audited inventory operations module (PR #13). These are useful foundations, not evidence that all production release gates or all seven roles are complete.

**Implementation rule:** inspect the current `main` tree and live database state at the start of each phase. Treat this document as the approved target architecture, not as a substitute for source review or production verification.
