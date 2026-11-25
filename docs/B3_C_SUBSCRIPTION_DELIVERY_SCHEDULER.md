# B3-C — Subscription delivery scheduler

## Runtime contract

- Vercel Cron calls `GET /api/cron/subscription-deliveries` daily at 18:45 UTC (00:15 Asia/Kolkata).
- The route computes the delivery date using the `Asia/Kolkata` timezone; it never trusts a caller-supplied date.
- Requests require `Authorization: Bearer <CRON_SECRET>`. Missing configuration fails closed; invalid tokens never initialize the service-role client.
- The route calls the existing service-role-only `public.generate_subscription_deliveries(p_delivery_date)` wrapper. It does not duplicate subscription eligibility, COD/prepaid activation, stock reservation, or locking logic.
- The generator is idempotent for a subscription/date/slot and uses row locking with `SKIP LOCKED`, so a manual replay after a timeout is safe.
- Errors return HTTP 500 and structured, non-secret logs. A failed Vercel Cron invocation should be manually replayed from a trusted operator context; the database generator makes that replay safe.

## Deployment configuration (not performed by this PR)

1. Add a high-entropy `CRON_SECRET` to the Vercel project's Environment Variables for Production (and Preview only if intentionally testing there).
2. Ensure `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` are configured in the same environment. The service-role key remains server-only.
3. Merge this PR and deploy the resulting commit to Vercel. Vercel activates the cron from the root `vercel.json`.
4. Verify the first invocation in Vercel Cron logs and confirm generated/skipped/replayed counts. Do not manually invoke against production unless the operator explicitly intends to generate that Kolkata date.

## Timing note

The schedule runs shortly after midnight Kolkata time, targeting the current local delivery date. It is deliberately scheduled in UTC because Vercel Cron schedules use UTC. Changing delivery preparation timing requires revisiting this schedule and the business cutoff policy together.
