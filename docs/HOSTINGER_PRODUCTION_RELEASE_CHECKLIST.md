# Dairybuy — Hostinger production release checklist

## Application deployment

- Hosting target: Hostinger Node.js website, using the repository's standard Next.js server (`next start`).
- Required runtime: Node.js 22.x.
- Required server-side environment variables: `NEXT_PUBLIC_SUPABASE_URL` for Dairybuy-production, the matching publishable/anon key, and `SUPABASE_SERVICE_ROLE_KEY` (server-only).
- Configure `NEXT_PUBLIC_SITE_URL=https://dairybuy.com` and ensure auth callback URLs in Supabase allow the production origin.
- Restart/redeploy the Node.js app after environment-variable changes.
- Hostinger hPanel is the only production cron scheduler; no Vercel deployment or Vercel Cron dependency is used.

## Subscription delivery scheduler

Hostinger Node.js websites support scheduled Node.js cron jobs, and cron schedules use UTC. For this application, use a protected HTTP call so the route reads the Node.js app's environment variables:

- hPanel path: Websites → Manage site → Advanced → Cron Jobs.
- Read-only account verification on 2026-12-04 confirmed the job already exists at `45 18 * * *` (00:15 Asia/Kolkata). Its 179-character command reads `CRON_SECRET` from the deployed app `.env` file and calls the protected route; it contains neither a literal secret nor the Supabase service-role key.
- Do not manually trigger the production endpoint during routine verification: it generates the current Kolkata delivery date. Check the hPanel cron output after its scheduled run instead.
- Command:

```sh
curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" "https://dairybuy.com/api/cron/subscription-deliveries"
```

- Schedule: `45 18 * * *` (18:45 UTC, 00:15 Asia/Kolkata).
- `CRON_SECRET` must be set in the Node.js app environment and the same value must be used in the cron command. Do not put the Supabase service-role key in the cron command.
- Test the route manually only when intentionally generating the current Kolkata delivery date. Confirm HTTP 200 and inspect the generated/skipped/replayed counts. Then verify hPanel cron output after the first scheduled invocation.

## Production database gate

**Read-only migration snapshot — 2026-12-04 (no hosted writes):**
- Canonical `main` SHA `331146d4a4e48585a1b8878b5740ae0f64e4d088` contains **71** migration SQL files.
- Dairybuy-dev has **67** migration ledger records; Dairybuy-production has **70**.
- Dev ledger differences: it contains non-canonical version `20261127145811` while main contains `20261127165343`; its canonical ledger is also missing `20261128090000`, `20261130210000`, `20261201114811`, and `20261202120000`.
- Production ledger differences: main versions `20261128090000`, `20261130210000`, and `20261202120000` are absent; Production contains additional non-main versions `20261130173400` and `20261130173405`.
- Read-only body comparison verified that Production alias `20261130173400` functionally matches main migration `20261128090000`, and `20261130173405` functionally matches `20261130210000`, after normalizing whitespace and line comments. Dev alias `20261127145811` functionally matches main `20261127165343`; its table COMMENT text differs, but the executable SQL matches after excluding that comment. Production's `20261201114811` version also matches the current source migration body despite a different stored `name` field.
- After canonicalizing those two Production aliases, the only actual main migration version still absent from Production is `20261202120000_extend_first_order_250ml_offer_to_canteen.sql`. It expands the first-order 250 ml gift to Canteen Milk. The current approved offer scope is Cow/Buffalo Milk only; do not apply this migration unless the owner explicitly approves expanding the offer.
- The current Production workflows still contain older 68/69-file and 67/68-ledger preflight assumptions. They are stale and must not be run or have their guards bypassed. Reconcile stored migration SQL bodies and schema/function state first, then produce a new exact ordered manifest and reviewed preflight.
- This is a ledger comparison only; it does not prove schema parity or that timestamp aliases are equivalent. No migration repair, apply, or production change was performed.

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
