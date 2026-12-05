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

The Admin routes are an evolving operations surface. The current P0–P3 implementation and remediation scope are tracked in `docs/ADMIN_P0_P8_EXECUTION_PLAN.md` and `docs/ADMIN_P3_ORDERS_DELIVERY_OPERATIONS_PLAN.md`. The approved identity model is one Primary/Super Admin login; the Recovery Admin is a recovery contact only, not a second login. P4–P8 remain roadmap items requiring separate approval.

## Release and migration safety

- Canonical repository: `editorsasaQs/Dairybuy1`.
- Active development branch: `feat/admin-p0-p8`; `main` is the production base and must not be modified during phase implementation.
- The migration chain and hosted environment parity must be audited from the current branch before any production migration. Do not rely on historical migration counts or manifests.
- Hosted Dev and Production schema/function/migration parity, customer prices, delivery slots and security findings must be reconciled before any hosted migration.
- No production deployment or hosted production migration is authorized by a green local CI run alone.

## Hostinger deployment target

The intended production target is Hostinger Business using Node 22.x and the repository's supported Next.js deployment configuration. Deployment, environment changes and cron configuration are separate gated production actions and require explicit owner approval. Do not infer deployment readiness from local tests or CI alone.

Do not place archives, backups, private files or credentials under `public/`; everything there is served to the internet.
