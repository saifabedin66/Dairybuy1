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

Copy `.env.example` to `.env.local` and supply the values from the intended Supabase project:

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

The admin routes are currently partial operations surfaces. A unified `/admin` dashboard and remaining procurement, inventory, vendor/pricing, COD reconciliation, customer/staff and reporting modules are tracked in `docs/PRODUCTION_READINESS_AND_ADMIN_INTEGRATION_ROADMAP_2026-11-25.md`.

## Release and migration safety

- The full app currently lives on `import/dairybuy-source-audit`; the default `main` branch must be verified to contain the full app before deployment.
- The source tree currently contains 63 SQL migration files. The older production manifest is being reconciled with the latest source and hosted environment audit. Do not run migration repair or apply hosted migrations based only on the old manifest.
- Hosted Dev and Production schema/function/migration parity, customer prices, delivery slots and security findings must be reconciled before any hosted migration.
- No production deployment or hosted production migration is authorized by a green local CI run alone.

## Hostinger deployment target

The intended production target is a Hostinger Node.js Web App using Node 22.x and the repository's Next.js standalone configuration. First deploy to a staging/temporary domain, configure all server environment variables and cron invocation, validate auth, checkout, scheduler and performance, then perform a backed-up domain cutover only after approval.

Do not place archives, backups, private files or credentials under `public/`; everything there is served to the internet.
