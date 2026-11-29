# Dairybuy — Hostinger production release checklist

## Application deployment

- Hosting target: Hostinger Node.js website, using the repository's standard Next.js server (`next start`).
- Required runtime: Node.js 22.x.
- Required server-side environment variables: `NEXT_PUBLIC_SUPABASE_URL` for Dairybuy-production, the matching publishable/anon key, and `SUPABASE_SERVICE_ROLE_KEY` (server-only).
- Configure `NEXT_PUBLIC_SITE_URL=https://dairybuy.com` and ensure auth callback URLs in Supabase allow the production origin.
- Restart/redeploy the Node.js app after environment-variable changes.
- The `vercel.json` cron configuration is not executed by Hostinger.

## Subscription delivery scheduler

Hostinger Node.js websites support scheduled Node.js cron jobs, and cron schedules use UTC. For this application, use a protected HTTP call so the route reads the Node.js app's environment variables:

- hPanel path: Websites → Manage site → Advanced → Cron Jobs.
- Command:

```sh
curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" "https://dairybuy.com/api/cron/subscription-deliveries"
```

- Schedule: `45 18 * * *` (18:45 UTC, 00:15 Asia/Kolkata).
- `CRON_SECRET` must be set in the Node.js app environment and the same value must be used in the cron command. Do not put the Supabase service-role key in the cron command.
- Test the route manually only when intentionally generating the current Kolkata delivery date. Confirm HTTP 200 and inspect the generated/skipped/replayed counts. Then verify hPanel cron output after the first scheduled invocation.

## Production database gate

The currently connected Production database has 67 migration records. The reviewed main branch has 68 SQL migration files; the only missing version is `20261128090000` (customer delivery order cutoffs). Use the dedicated protected workflow `.github/workflows/production-apply-pending-migrations.yml` only after its CI is green and the workflow preflight confirms Production is exactly the reviewed 67-migration prefix. The workflow applies only the single pending migration and verifies exact 68-version parity.

The pending migration must set morning order_cutoff_time to 00:00 and evening order_cutoff_time to 15:00 while preserving cancellation deadlines at 07:00 and 16:00. PR #25 corrects the previous SQL that incorrectly reused cancellation deadlines as order cutoffs. Do not run the protected workflow until that correction is merged and its regression tests pass.

Never use the first-install migration workflow against the existing non-empty Production database. It is intentionally guarded to refuse a non-empty target.

## Launch data gates

- Production catalogue currently has 12 active products and 22 orderable variants.
- Four standard-milk variants use vendor pricing rather than `product_variants.final_price_paise`; verify the live vendor selector returns positive 500 ml and 1 L prices.
- The Production inventory ledger currently has 22 rows and zero non-zero stock rows. The customer catalogue now fails closed and marks physical grocery SKUs unavailable until free stock is recorded. Use Admin → Inventory to receive only physically counted quantities; never seed guessed stock.
- Production has 4 approved/order-enabled vendors and 42 vendor-price history rows.
- Current Production delivery windows are 08:00–11:00 and 17:00–21:00, with 07:00 and 16:00 order/cancellation cutoffs.

## Verification

1. Merge reviewed code to `main` after all required GitHub Actions checks pass.
2. Deploy the exact merged main commit to Hostinger.
3. Run Production health verification: homepage, `/api/health`, `/api/catalogue`, and `/api/vendors/milk`.
4. Test customer signup/login, service-area validation, live milk pricing, cart price validation, COD checkout, order history and cancellation.
5. Test admin login, customer directory/activity, inventory operations, one-time order fulfilment and subscription-delivery queue.
6. Confirm the Hostinger cron job is saved and a controlled scheduler test returns HTTP 200.
7. Keep the public launch scope COD-only. Online payment collection/refunds are not launch-ready until a real payment gateway and verified webhook lifecycle are configured.
