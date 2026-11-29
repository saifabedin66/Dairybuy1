# Dairybuy — Hostinger production release checklist

## Canonical source and hosting target

- Canonical application repository: aryankhanstudent19-a11y/Dairybuy1.
- Production branch: main; deploy only an exact reviewed commit from this branch.
- Intended production host: Hostinger Node.js website, using the repository's standard Next.js server (next start).
- Required runtime: Node.js 22.x.
- The existing Hostinger website is dairybuy.com, on the active Hostinger Unlimited v6 plan. Its current Git auto-deployment still points to the legacy saif2345955/DairyBuy repository, branch main, deployed commit 5599ac2a9a6e1c2f4cb4a13b927d32583984f7a9 (read-only audit, 2026-11-29).
- The canonical repository is private. The Hostinger account currently has exactly one GitHub installation: account_login saif2345955, UUID 01a2047c-6898-71a9-97eb-895ad8968a4a. It does not yet have a Hostinger GitHub installation for aryankhanstudent19-a11y. Connect/authorize the Hostinger GitHub integration for aryankhanstudent19-a11y/Dairybuy1 before creating or switching a deployment; do not assume the existing installation can read the new private repository.
- Prefer a temporary Hostinger staging website/domain first. Preserve the existing dairybuy.com website until the new deployment passes staging verification. Do not delete the old website as a first step.
- dairybuy.com is already active in the same Hostinger account. No domain registrar transfer is required. Existing root ALIAS and www CNAME point to Hostinger CDN; preserve DNS during staging. Switch the production website attachment/source only after approval and rollback preparation.
- Existing SSL is active, HTTPS redirect is enabled and CDN is enabled. Hostinger server-side cache is currently disabled.
- The Hostinger Node.js app currently reports Node 22, Next.js, .next output and npm build. Keep the required Node 22 runtime.

## Required application environment

- Required server-side environment variables: NEXT_PUBLIC_SUPABASE_URL for Dairybuy-production, the matching publishable/anon key, and SUPABASE_SERVICE_ROLE_KEY (server-only).
- Configure NEXT_PUBLIC_SITE_URL=https://dairybuy.com and ensure auth callback URLs in Supabase allow the production origin.
- CRON_SECRET is required for subscription delivery scheduling. The Hostinger read-only environment audit on 2026-11-29 did not find this variable.
- Environment-variable listing masks values. Do not replace the entire Hostinger environment-variable set using masked values. Add/update CRON_SECRET through hPanel while preserving the existing Supabase keys and site URL, then restart/rebuild as required.
- The vercel.json cron configuration is not executed by Hostinger.

## Subscription delivery scheduler

Hostinger Node.js websites support scheduled Node.js cron jobs, and cron schedules use UTC. For this application, use a protected HTTP call so the route reads the Node.js app's environment variables:

- hPanel path: Websites → Manage site → Advanced → Cron Jobs.
- Command:

    curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" "https://dairybuy.com/api/cron/subscription-deliveries"

- Schedule: 45 18 * * * (18:45 UTC, 00:15 Asia/Kolkata).
- CRON_SECRET must be set in the Node.js app environment and the same value must be used in the cron command. Do not put the Supabase service-role key in the cron command.
- The Hostinger cron-job list was empty in the 2026-11-29 read-only audit.
- Test the route manually only when intentionally generating the current Kolkata delivery date. Confirm HTTP 200 and inspect the generated/skipped/replayed counts. Then verify hPanel cron output after the first scheduled invocation.
- The production health endpoint/workflow must fail readiness if CRON_SECRET is missing.

## Production database gate

- Production Supabase project: wjnzlacgihdihqnrbflx.
- Reviewed main branch contains 68 SQL migration files.
- Production has 67 applied migrations and is an exact prefix of main. The only missing version is 20261128090000 (correct_customer_delivery_order_cutoffs).
- The protected workflow .github/workflows/production-apply-pending-migrations.yml applies only this one reviewed migration after typed confirmation, exact-prefix preflight and dry-run, then verifies exact 68-version parity.
- Do not run the workflow until the production migration is explicitly approved and the final preflight still passes.
- Production's delivery windows and cancellation deadlines match: morning 08:00–11:00 with 07:00 cancellation deadline; evening 17:00–21:00 with 16:00 cancellation deadline. The current order-cutoff values do not match the required customer policy: morning is currently 07:00 (should be previous-day midnight), and evening is currently 16:00 (should be 15:00). The pending migration is intended to correct the explicit order cutoffs.
- Development Supabase project: xdtdryvccuflkrogvtdo. It also reports 67 migrations, but its history is not an exact prefix of main: it has 20261127145811 where main/production have 20261127165343, and it is missing 20261128090000. The two customer-activity migration files were inspected and contain identical SQL with different version timestamps. Reconcile the development migration ledger deliberately; do not blindly push production migration history into Dev.
- Never use the first-install migration workflow against the existing non-empty Production database. It is intentionally guarded to refuse a non-empty target.

## Launch data gates

- Production catalogue currently has 12 active products and 22 orderable variants.
- Four vendors are approved and order-enabled.
- Production has 14 current milk vendor price rows, all matching the approved per-delivery customer prices with zero additional delivery fee; 42 vendor-price history rows are retained.
- The live vendor-price rows include Canteen Milk Centre ₹29/₹50; Healthy Haryana ₹41/₹78 for cow and buffalo; VIP Pure Milk ₹48/₹92 for cow and buffalo; Ghosh Dairy ₹53/₹100 cow and ₹58/₹113 buffalo.
- The Production inventory ledger currently has 22 rows and all 22 have available_stock=0. The customer catalogue fails closed for physical grocery SKUs until stock is recorded. Use Admin → Inventory to receive only physically counted quantities; never seed guessed stock or display fictitious physical inventory as full.
- The owner has requested that Pro inventory should not show zero/unavailable. Resolve the business rule explicitly: record verified physical stock, or approve a properly designed vendor-backed/unlimited-supply mode with matching reservation and fulfilment semantics. Do not simply set stock to an arbitrary large number.
- Production leaked-password protection is disabled. Enable it in Supabase Auth before public launch.
- Supabase security advisors report nine RLS-enabled tables with no policies; direct anon/authenticated table grants were absent on those tables in the read-only check. Three authenticated SECURITY DEFINER COD RPC wrappers were reviewed: they delegate to private functions that enforce auth.uid(), customer ownership or admin checks. Do not revoke these intentionally used RPCs without replacing their contract.
- The nine no-policy tables are internal/service-only candidates and must retain restricted table grants; review service-role/definer access before changing them.

## Verification and rollout

1. Finish outstanding source corrections and pass all required GitHub Actions checks on the canonical main branch.
2. Reconcile Dev migration history and validate Dev schema/data before Production migration.
3. Resolve the production order-cutoff migration and leaked-password protection gate.
4. Resolve inventory supply semantics and receive only verified stock or approve a vendor-backed supply model.
5. Add CRON_SECRET in Hostinger without replacing the other environment variables; configure the Hostinger cron job.
6. Authorize Hostinger's GitHub integration for the private canonical repository.
7. Deploy the exact reviewed main commit to a temporary Hostinger staging website/domain first; verify build, environment, Supabase integration, live catalogue/prices, auth, COD checkout, cancellations, Admin operations and subscription delivery scheduler.
8. After staging passes, take/verify a backup and document rollback. Only then switch dairybuy.com to the new Hostinger deployment. Preserve the old website until post-switch smoke tests pass.
9. After the canonical Hostinger website is connected and serving the reviewed main commit, set the GitHub repository variable HOSTINGER_CANONICAL_REPO_CONNECTED=true to enable automatic production health verification. Keep it unset/false before cutover so CI does not mistake the legacy Hostinger deployment for the canonical app.
10. Run Production health verification: homepage, /api/health, /api/catalogue, /api/vendors/milk and /api/delivery-slots.
11. Test customer signup/login, service-area validation, live milk pricing, cart price validation, COD checkout, order history and cancellation.
12. Test admin login, customer directory/activity, inventory operations, one-time order fulfilment and subscription-delivery queue.
13. Confirm the Hostinger cron job is saved and a controlled scheduler test returns HTTP 200. Do not trigger a manual generation unless the operator intentionally intends to generate the current Kolkata delivery date.
14. Keep the public launch scope COD-only. Online payment collection/refunds are not launch-ready until a real payment gateway and verified webhook lifecycle are configured.
