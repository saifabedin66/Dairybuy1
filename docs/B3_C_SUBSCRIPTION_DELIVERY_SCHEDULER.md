# B3-C — Subscription delivery scheduler

## Runtime contract

- Hostinger hPanel Cron calls `GET /api/cron/subscription-deliveries` daily at 18:45 UTC (00:15 Asia/Kolkata).
- The route computes the delivery date using the `Asia/Kolkata` timezone; it never trusts a caller-supplied date.
- Requests require `Authorization: Bearer <CRON_SECRET>`. Missing configuration fails closed; invalid tokens never initialize the service-role client.
- The route calls the existing service-role-only `public.generate_subscription_deliveries(p_delivery_date)` wrapper. It does not duplicate subscription eligibility, COD/prepaid activation, stock reservation, or locking logic.
- The generator is idempotent for a subscription/date/slot and uses row locking with `SKIP LOCKED`, so a manual replay after a timeout is safe.
- Errors return HTTP 500 and structured, non-secret logs. A failed Vercel Cron invocation should be manually replayed from a trusted operator context; the database generator makes that replay safe.

## Deployment configuration — Hostinger

The production scheduler is owned by Hostinger hPanel. There is no Vercel deployment or Vercel Cron dependency. A read-only Hostinger account check on 2026-12-04 confirmed the subscription-delivery cron is already configured at `45 18 * * *`; its 179-character command reads `CRON_SECRET` from the deployed app `.env` file and calls the protected route. The command does not contain a literal secret or the Supabase service-role key. No manual production invocation was performed because it could generate live deliveries. For future changes, use:

1. Add a high-entropy `CRON_SECRET` to the Node.js application's Environment Variables in hPanel. Keep `SUPABASE_SERVICE_ROLE_KEY` server-only and ensure `NEXT_PUBLIC_SUPABASE_URL` points to Dairybuy-production.
2. Deploy/restart the Node.js app so the route receives the configured environment.
3. In hPanel open Websites → Manage site → Advanced → Cron Jobs. Create a custom cron job that calls the protected route:
   `curl -fsS -H "Authorization: Bearer YOUR_CRON_SECRET" "https://dairybuy.com/api/cron/subscription-deliveries"`
4. Set the schedule to `45 18 * * *` (18:45 UTC = 00:15 Asia/Kolkata). Hostinger cron schedules run in UTC.
5. Run one controlled manual test only when an operator intends to generate the current Kolkata delivery date. Confirm HTTP 200 and the returned generated/skipped/replayed counts, then verify the cron output in hPanel after the first scheduled run.

The hPanel cron command must use the same secret as the app's `CRON_SECRET`. Do not place the service-role key in the cron command. Hostinger cron commands do not automatically inherit the Node.js app's environment variables; this route-call pattern uses the app's existing environment and only passes the route secret in the Authorization header.

## Timing note

The schedule runs shortly after midnight Kolkata time, targeting the current local delivery date. It is deliberately scheduled in UTC because Hostinger hPanel cron schedules use UTC. Changing delivery preparation timing requires revisiting this schedule and the business cutoff policy together.
