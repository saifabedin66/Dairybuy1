# Dairybuy

Dairybuy is a centrally managed dairy delivery storefront for Kolkata. This repository is the canonical source of truth for the customer website and its integrated owner/admin operations.

## Stack

- Next.js 16 App Router, React 19, TypeScript, Tailwind CSS 4
- Supabase PostgreSQL, Auth, RLS and transactional RPCs
- Node.js 22.x (see `.nvmrc`)
- Playwright, Vitest and Supabase pgTAP regression tests

## Local setup

```bash
npm ci
npm run dev
```

## Required environment

Copy `.env.example` to `.env.local` and supply values from the intended Supabase project:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY` or `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never prefix it with `NEXT_PUBLIC_`)
- `NEXT_PUBLIC_SITE_URL`
- `CRON_SECRET` for the protected subscription-delivery scheduler endpoint

Customer cart, address, order, checkout and subscription operations use the cookie-authenticated Supabase client and database authorization. The service-role client is restricted to explicitly trusted server-side operations.

## Validation

| Command | Purpose |
|---|---|
| `npm run lint` | ESLint |
| `npm run typecheck` | Next route type generation and TypeScript |
| `npm test` | Vitest unit tests |
| `npm run build` | Production Next.js build |
| `npm run test:e2e` | Playwright browser regression |

The CI workflows also start disposable local Supabase, apply the repository migration chain, and run pgTAP/RBAC/concurrency and authenticated browser tests. Never point CI or local regression tests at hosted Production.

## Current app routes

- Customer storefront: `/`, `/products`, `/milk`
- Account, addresses, orders and subscriptions: `/account/*`
- Owner/admin one-time order queue: `/admin/orders`
- Owner/admin subscription delivery queue: `/admin/subscription-deliveries`

Admin implementation and remaining remediation are tracked in `docs/ADMIN_P0_P8_EXECUTION_PLAN.md` and the related phase audit/runbook documents. The approved identity model is one Primary/Super Admin login; the Recovery Admin is a recovery contact only, not a second login. A feature being present on `main` or passing CI does not by itself authorize a Production database change or deployment.

## Repository and release safety

- Canonical repository: `saifabedin66/Dairybuy1`.
- Integration target: `main`; implement changes on isolated feature/chore branches and merge through reviewed pull requests.
- The migration chain and hosted environment parity must be audited from the exact current commit before any Production migration. Do not rely on historical migration counts or manifests.
- Hosted Dev and Production schema/function/migration parity, customer prices, delivery slots and security findings must be reconciled before any hosted migration.
- No Production deployment or hosted Production migration is authorized by a green CI run alone.

## Business invariants

- Dairybuy is centrally managed; do not introduce a seller marketplace or seller app.
- Customer delivery windows are **08:00–11:00 AM** and **05:00–09:00 PM**. These are finalized values, not open configuration suggestions.
- Customer-facing prices and order totals must come from authoritative server/database calculations.
- Refund wallet balances are for future Dairybuy orders and are not withdrawable.
- Preserve customer isolation, immutable order snapshots, idempotent financial/stock operations and audited Admin actions.
- Complimentary first-order milk must remain zero-priced and must not expose internal product/vendor details in customer-facing price-detail views.

## Hostinger deployment target

The intended Production hosting target is Hostinger using Node.js 22.x and the repository's supported Next.js deployment configuration. Deployment, environment changes and cron configuration are separate gated Production actions and require explicit owner approval. Verify the deployed source commit and runtime health rather than inferring deployment readiness from CI alone.

Do not place archives, backups, private files or credentials under `public/`; everything there is served to the internet.
