# Dairybuy — Historical Consolidated Project Package

> **Historical snapshot:** This handover describes an older consolidated package and is not the current Phase 3 status or release-readiness authority. Use the root `README.md`, `docs/ADMIN_P0_P8_EXECUTION_PLAN.md`, and `docs/ADMIN_P3_ORDERS_DELIVERY_OPERATIONS_PLAN.md` for the canonical repository, current branch scope, and verified CI status. Do not use this document's historical deployment/readiness statements as current instructions.

This archive consolidates the latest customer-facing Next.js project, Phase 4.1 catalogue corrections, the AppDeploy dashboard source, project documents and historical source ZIP snapshots.

## Start here

1. Read `docs/PHASE4_1_AUDIT_REPORT.md`.
2. Read `docs/PHASE4_1_KNOWN_LIMITATIONS.md`.
3. Review `data/confirmed-product-catalogue.csv`.
4. Read `project-documents/Dairybuy — Master Project Blueprint v1.1 (1).docx`.
5. Install and verify the Next.js project using the commands in `README.md`.

## Folder layout

- Root: canonical Next.js customer website and current Phase 4/4.1 code.
- `src/`: existing customer frontend, API routes and service logic.
- `supabase/migrations/`: schema, seed, RLS and Phase 4.1 catalogue migration.
- `data/`: normalized confirmed CSV used for reconciliation.
- `project-documents/`: original owner-uploaded CSV and project blueprint.
- `integrations/appdeploy-operations-dashboard/`: separate AppDeploy dashboard source project. It is not merged into the Next.js application.
- `project-history/original-uploads/`: original ZIP uploads retained as source snapshots.

## Product catalogue scope

The latest owner CSV confirms 16 non-milk variants across Ghee, Butter, Cheese, Doi and Sweets. It does not confirm Bread, Eggs, Banana, Fruit Juice or Jam. Those five items are disabled/removed from active catalogue data. Existing image assets are retained but no new image URLs are inferred.

Milk vendor pricing is not included in the new CSV; the previously owner-confirmed milk vendor prices remain unchanged.

## Important status

This is a consolidated development package, **not a production-ready release**. Current API data services still use local TypeScript datasets; they are not yet connected to Supabase queries. Migrations, RLS runtime behavior, automated tests, lint, typecheck and production build require verification in a network-enabled development environment. No production deployment, payment processing or AppDeploy connection has been performed.

## 2026-11-15 — Storefront visual direction refresh

- Adapted the visual language of `https://github.com/MarcosCamara01/ecommerce-template` for Dairybuy: floating pill navigation, editorial typography, image-led product presentation, generous whitespace, rounded product surfaces and refined responsive spacing.
- Kept Dairybuy's selected brand palette only: `#1761DF`, `#132A52`, `#EAF3FF`, `#F8FBFF`, `#FFD66B`, `#DFF7EE`, `#FFFFFF`, with `#71809A` and `#DCE7F7` for muted text and borders.
- Replaced legacy purple/terracotta accents in customer and admin UI with the selected palette. No reference-template product model, fashion copy, Stripe flows or external backend was copied.
- Preserved Dairybuy's Next.js routes, Supabase/auth/RLS, catalogue, cart, COD checkout, order lifecycle and admin workflows.
- Verification for this visual-only pass: source-level palette scan completed; full dependency install/build/browser QA still required before production release.
