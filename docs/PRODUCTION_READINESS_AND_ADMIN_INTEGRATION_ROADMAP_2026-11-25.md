# Dairybuy1 — Production Readiness and Admin Integration Roadmap
**Audit date:** 2026-11-25  
**Canonical repository:** `aryankhanstudent19-a11y/Dairybuy1`  
**Working branch:** `import/dairybuy-source-audit`  
**Target host:** Hostinger Node.js Web App (not Vercel)

## Owner decision

The old `saif2345955/DairyBuy` repository is out of scope. Dairybuy1 is the only source of truth going forward. Do not port work back to the old repository and do not deploy from it.

## Current repository / release state

- The repository default branch `main` is currently only a minimal README bootstrap. The full application lives on `import/dairybuy-source-audit`.
- PR #1 imports the full application into `main`; it is still open and unmerged.
- The latest known green complete CI run before the new performance changes was run #69 / commit `4ffd2ab7ff4a5fea61f67efef2390d44ecd25bad`, with `verify`, `database-rbac`, and `auth-e2e` all passing.
- Performance changes introduced a compile failure in `src/app/api/catalogue/route.ts` because the route called the old loader name after importing the new one. The exact TS2304 failure was fixed in commit `d973cac73e504ab0f3ce0978fe098be167ee6c0d`. Auth and performance workflows for that commit are running; do not call them green until the run results complete.
- No Hostinger deployment from Dairybuy1 has been performed. No production database migration has been performed from this branch.

## Customer-facing product readiness

| Area | Current state | Remaining acceptance work |
|---|---|---|
| Premium customer storefront | Main pages and product catalogue exist | Full final Android/mobile visual and interaction pass |
| Authentication | Customer auth and callback/session checks exist | Full regression on latest commit; production redirect/env verification |
| Addresses/service area | Address CRUD/default and pincode/service-area checks exist | Verify all supported Kolkata launch pincodes and edge cases |
| Cart/pricing | DB-backed cart and authoritative price validation exist | Verify all current 16 variants, vendor prices, snapshots and stale-price behavior |
| Checkout | COD transactional order creation, idempotency and cancellation paths exist | Complete latest E2E and real hosted-Dev parity verification |
| Payment | COD path exists; subscription contract has COD-only launch guard | Online gateway/provider, webhook signature verification, retries/refunds/reconciliation remain a separate phase unless owner confirms COD-only launch |
| Orders | Customer order history/status and delivery confirmation exist | Full customer journey regression |
| Subscriptions | Quote/checkout/lifecycle controls and 7/30-day plans exist | Hosted migration parity; verify pause/resume/skip/cancel/vendor change |
| First-order 250 ml offer | DB foundation and transactional COD claim migrations exist | Confirm offer enablement and cap behavior against hosted Dev; test all 100-claim and cancellation races |
| Scheduler | Secure subscription-delivery cron API exists | Configure Hostinger cron invocation, secret, timezone, retries and run monitoring |
| SEO/assets | Metadata, responsive image assets and banner file exist | Sitemap/robots/canonical/OG audit and verify actual deployed binary assets |
| Speed | 15s public-data cache, ISR, anonymous auth bypass and active-only hero rendering authored | CI green, 100-connection smoke benchmark, Lighthouse/Core Web Vitals and real Android profiling |

## Admin panel integration — actual state

### Already present in the Next.js app
- `/admin/orders` — owner/admin-only one-time COD order queue with date/slot/area/status filters and pagination.
- `/admin/orders/[id]` — one-time order detail and guarded status actions.
- `/admin/subscription-deliveries` — owner/admin-only subscription delivery queue with date/status filters (up to 100 rows).
- `/admin/subscription-deliveries/[id]` — delivery detail and safe dispatch/delivered/failed actions through existing database RPCs.
- Server-side `user_roles` checks and database/RLS/RPC authorization boundaries exist. Legacy manager/operations_staff values are not currently granted operational access.

### Not integrated / not complete
- No `/admin` home/dashboard landing page or unified navigation shell.
- The preserved AppDeploy/Lovable dashboard under `integrations/appdeploy-operations-dashboard` is a separate Vite/TanStack app. It has not been connected to Supabase, its authentication/RBAC has not been audited for live use, and it has not been deployed as an admin application.
- No complete admin UI for product/category/variant CRUD, vendor management, vendor-price governance, inventory receiving/adjustment, stock ledger, procurement aggregation, delivery runs/agents, COD cash handover/reconciliation, customer management, staff/role management, offer configuration, analytics, settings, audit logs or support.
- No delivery-agent/staff role workflow: current database policy deliberately limits effective staff access to owner/admin. Do not expose manager/operations roles until database and app permissions are designed together.
- No complete admin E2E journey covering every role and mutation.

### Recommended admin integration approach
Build the admin portal into the same Next.js application first, reusing its cookie session, server-only Supabase client, existing authorization service and existing transactional RPCs. Preserve the standalone AppDeploy source as a visual/reference artifact until its component and workflow value is audited. Do not run two separate auth implementations or duplicate privileged business logic. Add modules incrementally behind owner/admin gates and RLS.

## Database / migration release blockers

- Current source tree contains **63 migration SQL files**.
- `docs/PRODUCTION_MIGRATION_MANIFEST.md` still describes a 58-file source baseline and is stale. It must be reconciled against all 63 files and current schema/function definitions before any hosted migration.
- The environment audit reports Dev/Production migration history and schema drift, including a vendor-contact migration timestamp mismatch and Production-only offer migration history.
- The three customer-feedback migrations dated 2026-11-25 are present in the source but are not recorded as applied in either hosted environment in the last read-only audit.
- Hosted Dev and Production each had only 7/14 target milk-price rows matching the approved values; all 14 violated the intended zero-extra-delivery-fee contract. Canteen public catalogue prices were ₹38/₹60 rather than ₹29/₹50.
- Delivery windows and cutoff/cancellation times differ between hosted environments and the customer-approved source migration.
- Security Advisor reported 9 RLS-enabled tables without policies, 3 exposed SECURITY DEFINER RPCs needing caller/grant review, and leaked-password protection disabled. Do not add broad policies or revoke RPCs blindly.
- Do not repair migration history or apply migrations until actual SQL/schema/function parity, backup, rollback and isolated full-chain tests are complete.

## Hostinger deployment compatibility / constraints

- Hostinger officially supports Next.js Node.js web apps and Node 22.x on Business/Unlimited web hosting and Cloud plans. The repository pins Node 22.x and uses Next.js 16 with `output: "standalone"`.
- Hostinger deployment settings, environment variables, build command, start command, root directory and app process must be checked in the actual Hostinger dashboard before first deploy.
- Hostinger web/cloud Node.js hosting does not support always-running background workers, inbound WebSockets, custom ports, Docker or self-hosted Redis. Use Hostinger cron for the existing scheduled API, or choose VPS if a persistent worker/Redis becomes necessary.
- Do not switch the existing production domain/site destructively. First verify whether the domain currently hosts WordPress/PHP, create a backup, preserve email/MX records, and use a staging subdomain/temporary domain for the first Node app preview. Move the main domain only after owner approval and smoke tests.
- Keep all Supabase credentials in Hostinger server environment variables. Never expose the service-role key in a `NEXT_PUBLIC_*` variable.

## Ordered implementation gates

### Gate 0 — Make the full app branch canonical
1. Fix current compile failure and wait for full CI.
2. Fix every failing lint/type/unit/build/DB/RBAC/E2E test; rerun until green.
3. Reconcile PR #1 contents and review all source-import files.
4. Merge the full app into `main`; confirm `main` contains the app and workflows before connecting Hostinger.

### Gate 1 — Customer production readiness
1. Complete mobile screenshot/UI/UX and touch-to-visible-feedback audit.
2. Complete catalogue, vendor pricing, delivery-fee, cart snapshot and checkout regression.
3. Reconcile all 63 migrations and hosted Dev schema/function parity; test the full chain on disposable Supabase.
4. Apply approved migrations to hosted Dev only after backup and rollback approval; verify all customer prices, delivery windows, cutoffs, subscription quote, COD order and scheduler.
5. Configure Hostinger cron and test scheduled delivery generation, duplicate-run protection and alerts.
6. Complete security/RLS/RPC, auth, secrets, error handling, backup/restore and performance tests.
7. Run 10/25/50/100 concurrency benchmarks in isolated staging; prove p95, throughput and error budgets.

### Gate 2 — Admin portal MVP
1. Create `/admin` landing dashboard and unified protected navigation.
2. Finish order queue/detail/action UX and subscription delivery queue/detail/action E2E.
3. Add product/category/variant and vendor/price read views first; add mutations only with audit logging and owner confirmation.
4. Add inventory ledger, receiving/adjustment and low-stock views using existing RPCs.
5. Add procurement manifest and delivery run sheets with clear operational date/slot grouping.
6. Add COD cash collection/handover/reconciliation views; never mark COD paid merely because delivery was completed.
7. Add customer lookup and role management (owner-only role assignment); keep manager/agent roles disabled until matching RLS and RPC permissions exist.
8. Integrate offer settings, system health, scheduler history, audit logs and reporting.
9. Add admin Playwright E2E for owner, admin, customer-denied, unauthorized API and concurrent mutation cases.

### Gate 3 — Hostinger staging and production launch
1. Verify Business plan Node app support and available CPU/RAM/process limits.
2. Deploy `main` to a temporary/staging domain first with Node 22, correct root, build/start settings and environment variables.
3. Verify health, auth callbacks, image delivery, API cache, Supabase, checkout/COD, subscription cron and admin access.
4. Run controlled load tests and monitor CPU/RAM/I/O, DB connections and errors.
5. Back up current domain website/files and DNS zone; preserve email MX records.
6. Connect `dairybuy.com` only after staging acceptance and owner approval; verify SSL, www/apex redirects, DNS and rollback.
7. Perform final production smoke test and monitor first live orders/deliveries.

## Definition of production ready

No release claim until: canonical `main` contains the full app; latest CI is green; 63-migration manifest and hosted schema are reconciled; all prices/delivery rules match approved contract; security/RLS/RPC audit is accepted; staging Hostinger deploy is healthy; 100-connection test and mobile Core Web Vitals meet agreed budgets; backups/rollback and cron monitoring are verified.

## Explicitly not done

No migration was applied to hosted Dev/Production; no production deployment; no Hostinger DNS/domain cutover; no payment gateway or webhook integration; no live AppDeploy dashboard connection; no 100-user production load test.


## Additional Hostinger preflight fixes found during this audit

- The initial source used `output: "standalone"` while `package.json` started the app with `next start`. Next.js documents these as incompatible: standalone output must be started with the generated `.next/standalone/server.js`. To avoid an unverified Hostinger entry-file/static-copy setup, the source was changed to standard Next.js Node-server output, matching `npm run start`. The latest build workflow must confirm this path.
- The auth email callback origin previously hard-coded `https://dairybuy.com` whenever `NODE_ENV=production`, even if a staging `NEXT_PUBLIC_SITE_URL` was configured. It now prefers `NEXT_PUBLIC_SITE_URL`, then the Playwright base URL, and only then the production fallback. Focused tests were added for staging, production fallback, development and trailing slash handling.
- The route loader mismatch found in the previous CI run was corrected; the newest workflow run must confirm the fix.
- Hostinger supports Next.js and Node 22.x on Business/Unlimited and Cloud Node.js app hosting. Its Web/Cloud Node.js runtime does not support persistent background workers, inbound WebSockets, Docker, custom ports or a self-hosted Redis service. The existing protected cron endpoint should be invoked by a Hostinger scheduled cron request; do not rely on an always-running in-process scheduler.
- Hostinger documents Next.js process/resource limits and notes that one Next.js app may consume roughly 10–11 threads. A 100-connection smoke test in GitHub Actions is not a guarantee of 100 production visitors on the current Business plan; final acceptance must include Hostinger CPU/RAM/process usage and realistic staging load.
