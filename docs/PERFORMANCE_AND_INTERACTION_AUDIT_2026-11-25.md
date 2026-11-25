# Dairybuy Performance and Interaction Audit — 2026-11-25

## Scope

This is a source-level performance correction on the isolated source-import branch. It does not deploy the code or change either hosted database.

## Confirmed bottlenecks in the imported source

1. The homepage and product catalogue were explicitly forced dynamic. The homepage therefore re-read public catalogue and milk data on every request.
2. The public catalogue and milk vendor API routes used `Cache-Control: no-store`, so CDN/browser shared caching could not help anonymous traffic.
3. The Supabase proxy called `auth.getClaims()` even when a visitor had no Supabase auth-session cookie, adding an avoidable auth network round trip to anonymous storefront requests.
4. Existing mobile tests verified hit-area size and that taps eventually changed state, but did not enforce a tap-to-visible-feedback latency budget.
5. No repeatable 100-concurrent-connection storefront load test was present in the imported source.

## Implemented on `import/dairybuy-source-audit`

- Public catalogue and milk-vendor database reads now use a server-only service-role client inside Next.js `unstable_cache` with a 15-second revalidation window. Only explicitly selected public catalogue/vendor fields are mapped to customer-facing DTOs. Customer carts, addresses, orders and account state are never cached.
- Homepage now uses 15-second ISR rather than `force-dynamic`.
- Product catalogue retains request-specific category navigation, but its public DB read uses the shared 15-second server cache.
- Public catalogue and milk API responses use `public, s-maxage=15, stale-while-revalidate=60`. Error responses remain `no-store`.
- Anonymous requests without a Supabase auth-session cookie skip `auth.getClaims()`; requests carrying an auth-session cookie retain the normal claims/session-refresh path.
- Mobile Playwright now enforces a 500 ms tap-to-visible-state budget for hero and milk-quantity interactions.
- Added a pinned Autocannon 8.0.0 CI workflow that benchmarks `/`, `/products`, `/milk`, `/api/catalogue`, and `/api/vendors/milk` with 100 concurrent connections for 15 seconds each. The smoke budget is p95 <= 2500 ms, at least 10 requests/second, and zero errors/timeouts/non-2xx responses.

## Safety and correctness boundaries

- Checkout still validates authoritative DB prices; storefront cache is not a pricing authority for order creation.
- Cache contains only public catalogue/vendor information. Never use it for user/session/cart/checkout data.
- Price/catalogue changes may take up to 15 seconds to appear on cached public storefront surfaces. Checkout must always revalidate the current price.
- The 100-connection test is a controlled CI smoke benchmark, not proof of a production capacity/SLA. It must pass before claiming 100 concurrent visitors are handled quickly.
- No load test was sent to production. No hosted Supabase migrations or Production deployment were performed.

## Verification status

- Source changes committed in the PR branch; GitHub Actions verification is running.
- Mobile tap latency assertions and API DTO/cache-header contract assertions are part of the mobile Playwright suite.
- The 100-connection Autocannon workflow is added to the repository default branch so PRs can execute it; its result is pending.
- The Vercel-linked `dairybuy` project currently reports the latest deployment as READY but with no production target; its latest deployment is from `fix/customer-image-clickability`, commit `59bbe106f6c9c60a30602940ebfc8e0f2674a0a4`, not this source-import PR. The domain returns HTTP 200, but this is not evidence that the current branch is deployed.
- Vercel's retained error summary reported historical catalogue database configuration errors (23 occurrences on the homepage) and one missing `CRON_SECRET` error. No runtime logs were available in the latest 30-minute window.

## Next performance stages

1. Wait for lint, typecheck, unit tests, production build, database regression and mobile Playwright results.
2. Review the Autocannon p95/RPS/error output and fix any failing route before repeating.
3. Add Lighthouse CI/Core Web Vitals checks (LCP, INP, CLS) against a deployed preview after the build is available.
4. Profile image payloads, client JavaScript, font loading, long tasks and layout shifts on a real Android mobile viewport.
5. Run a stepped load test (10 -> 25 -> 50 -> 100 concurrent clients) and observe Supabase connection saturation, DB query latency, cache hit ratio, Vercel function duration and error rates.
6. Only after the preview passes should we promote the same verified commit to the agreed production host and repeat a cautious production health check.

## Open release blockers

- Hosted Dev/Production migration parity and live price/slot mismatches remain unresolved; see `ENVIRONMENT_MIGRATION_AUDIT_2026-11-25.md`.
- Full source integration PR #1 remains open; `main` is not yet the full app branch.
- Subscription artwork binary must still be replaced in the repository's `public/images/banners/Subscription_banner.webp`; generating a separate WebP file alone does not update the website asset.
- The 13-screenshot correction checklist still needs its final manual visual/device pass; see `CUSTOMER_FEEDBACK_CORRECTION_CHECKLIST.md`.


## Deployment source-of-truth reconciliation

Vercel project `dairybuy` is linked to GitHub repository `saif2345955/DairyBuy`, not this audit/import repository `aryankhanstudent19-a11y/Dairybuy1`.

- Latest Vercel preview deployment: READY, branch `fix/customer-image-clickability`, commit `59bbe106f6c9c60a30602940ebfc8e0f2674a0a4`.
- The preview history includes separate commits for public catalogue caching, product-page caching, active-only hero image loading, and anonymous-session refresh bypass.
- Latest listed READY production deployment: branch `main`, commit `5599ac2a9a6e1c2f4cb4a13b927d32583984f7a9`.
- The custom domains `dairybuy.com` and `www.dairybuy.com` are attached to the Vercel project; the domain responded HTTP 200 during this audit.
- The performance changes authored in this Dairybuy1 source-import branch do not automatically deploy to the Vercel-linked original repository.

Before release, reconcile the original `saif2345955/DairyBuy` source with this audit branch and port only missing fixes. Do not assume the new branch is deployed or replace the linked Git repository as part of a performance patch.


## Live Hostinger domain probe (2026-11-25)

The actual custom domain `dairybuy.com` is currently served by Hostinger HCDN (`server: hcdn`, `platform: hostinger`), not by the Vercel preview. One read-only request per route returned:

| Route | HTTP | HCDN upstream time | Cache-Control | HCDN cache |
|---|---:|---:|---|---|
| `/` | 200 | 624 ms | `private, no-cache, no-store` | DYNAMIC |
| `/products` | 200 | 345 ms | `private, no-cache, no-store` | DYNAMIC |
| `/milk` | 200 | 250 ms | `s-maxage=31536000` | DYNAMIC |
| `/api/catalogue` | 200 | 320 ms | `no-store` | DYNAMIC |
| `/api/vendors/milk` | 200 | 694 ms | `no-store` | DYNAMIC |

These are single-request origin/upstream timings, not a load test or full browser Core Web Vitals. Homepage HTML was about 226 KB and the products page about 87 KB in the fetched response.

The live Hostinger API also confirms the known pricing drift:
- Public catalogue still returns Canteen Milk ₹38 / ₹60, instead of ₹29 / ₹50.
- Milk vendor API still adds delivery components (e.g. Healthy Haryana 500 ml ₹50 display + ₹9 delivery; 1 L ₹85 + ₹7 delivery) instead of the approved final customer prices ₹41 / ₹78 with free delivery.
- The public API responses are marked `no-store`, so every visitor can trigger a fresh dynamic backend read.

This is the concrete current performance/pricing fault: public pages and public catalogue APIs are not being served from a shared cache on the live Hostinger domain. The source branch fixes authored in `Dairybuy1` do not affect Hostinger until they are ported into the actual Hostinger-linked source and deployed there. Do not run a 100-user test against production while the cache/price mismatch remains unresolved; use the isolated CI load test first.
