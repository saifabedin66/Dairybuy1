# Dairybuy Customer Feedback Correction Checklist

Source of requirements: 13 customer-feedback screenshots and 3 updated milk-pricing screenshots supplied in the project conversation. This file is the implementation source of truth; do not ask an agent to re-analyze the screenshots.

## A. Homepage and content (screenshots 1–10)

- [ ] Announcement strip: say "Delivery is FREE" and "Cash on Delivery Available".
- [ ] Location strip: show "Kolkata, West Bengal"; retain pincode check and validate against configured service areas. Do not claim every Kolkata pincode is serviceable.
- [ ] Remove Morning/Evening delivery wording from the top location strip.
- [ ] Fresh Picks supporting copy: "Select your preferred quantity and add dairy items to your cart."
- [ ] Milk configurator: use simple "Select Quantity" wording/interaction; quantity, live price and Add to Bag must work; preserve vendor/milk type selection and supported pack rules.
- [ ] Subscription banner artwork: remove Dairybuy brand name/logo from the artwork only; preserve the rest of the image. (Requires asset-level image edit; do not pretend changing alt text edits the image.)
- [ ] Shorten homepage by removing the three repetitive product sections identified in feedback; preserve important categories/products and do not delete database records.
- [ ] Remove redundant red/pink introductory lines above Product Catalogue and Milk Configurator; preserve bold headings.
- [ ] About heading: "Your local dairy, just a tap away".
- [ ] About second paragraph exact copy: "Dairybuy collects buffalo and cow milk from vendors and deliver it to your doorstep in morning and evening window. Dairybuy also brings firni, traditional misti doi, pure ghee, butter and other breakfast items to your table."
- [ ] Separate Firni into its own category; do not place it under Doi. Keep Misti Doi and Tok Doi under their appropriate Doi category.
- [ ] Remove customer-facing word "Approved" throughout the website while preserving vendor names and vendor records.
- [ ] Remove the redundant product/category sections specified in the screenshots without removing products from the catalogue.

## B. Delivery and cancellation rules

- [ ] Delivery fee presented to customer is FREE; do not add a separate delivery fee on top of the supplied customer-per-delivery milk rates.
- [ ] Morning delivery window: 8:00 AM–11:00 AM.
- [ ] Evening delivery window: 5:00 PM–9:00 PM.
- [ ] Morning order cutoff: previous day until 12:00 AM (midnight).
- [ ] Evening order cutoff: same day until 3:00 PM.
- [ ] Morning cancellation cutoff: 7:00 AM.
- [ ] Evening cancellation cutoff: 4:00 PM.
- [ ] Show cancellation cutoff context only in the cancellation flow; enforce the same rule server-side, not only in UI.
- [ ] Audit existing delivery-slot records, Kolkata timezone handling, subscription scheduler and cancellation API before changing times.

## C. Cart and checkout (screenshots 11–12)

- [ ] Remove confusing "Highest applicable fee, charged once at checkout" wording.
- [ ] Show product price as soon as item/quantity is selected.
- [ ] Show transparent cart breakdown: product subtotal, delivery fee (₹0 if free), final payable total.
- [ ] Fix "Review latest total" so it returns and displays authoritative database pricing.
- [ ] Show final payable amount before COD confirmation.
- [ ] Recalculate prices server-side; never trust client-submitted price.
- [ ] Ensure no additional delivery fee is charged on top of the listed customer-per-delivery milk rates.
- [ ] Test quantity, vendor, delivery date/slot, COD and idempotent order creation.

## D. Authentication, interaction and concurrency (screenshot 13)

- [ ] Add/fix password show/hide eye control; retain validation and never log/store plaintext passwords.
- [ ] Fix mobile touch response for buttons, links, product cards, quantity selectors, Add to Bag, configurator, navigation, cart and checkout.
- [ ] Verify each CTA routes to its intended page; remove dead/wrong links.
- [ ] Test two or more simultaneous customers.
- [ ] Verify cart/session ownership isolation, RLS, concurrent cart mutations, order idempotency, inventory locking and race-condition handling.
- [ ] No shared mutable customer state; one customer's cart or personal data must never leak to another.

## E. Updated milk subscription pricing (3 pricing screenshots)

All prices below are exact customer-per-delivery rates and subscription totals supplied by the business. Do not infer prices for any unlisted pack size.

### Cow milk

| Vendor | Pack | Customer price / delivery | 7 days | 30 days |
|---|---:|---:|---:|---:|
| Healthy Haryana Milk Centre | 500 ml | ₹41 | ₹287 | ₹1,230 |
| Healthy Haryana Milk Centre | 1 L | ₹78 | ₹546 | ₹2,340 |
| VIP Pure Milk | 500 ml | ₹48 | ₹336 | ₹1,440 |
| VIP Pure Milk | 1 L | ₹92 | ₹644 | ₹2,760 |
| Ghosh Dairy | 500 ml | ₹53 | ₹371 | ₹1,590 |
| Ghosh Dairy | 1 L | ₹100 | ₹700 | ₹3,000 |

### Buffalo milk

| Vendor | Pack | Customer price / delivery | 7 days | 30 days |
|---|---:|---:|---:|---:|
| Healthy Haryana Milk Centre | 500 ml | ₹41 | ₹287 | ₹1,230 |
| Healthy Haryana Milk Centre | 1 L | ₹78 | ₹546 | ₹2,340 |
| VIP Pure Milk | 500 ml | ₹48 | ₹336 | ₹1,440 |
| VIP Pure Milk | 1 L | ₹92 | ₹644 | ₹2,760 |
| Ghosh Dairy | 500 ml | ₹58 | ₹406 | ₹1,740 |
| Ghosh Dairy | 1 L | ₹113 | ₹791 | ₹3,390 |

### Canteen milk — single vendor

Vendor: Canteen Milk Centre

| Particular | 500 ml | 1 L |
|---|---:|---:|
| Purchase price | ₹23 | ₹45 |
| Margin | ₹6 | ₹5 |
| Customer selling price / delivery | ₹29 | ₹50 |
| 7-day plan | ₹203 | ₹350 |
| 30-day plan | ₹870 | ₹1,500 |

### Pricing rules and validation

- 7-day total = customer price per delivery × 7.
- 30-day base plan price = customer price per delivery × 30; apply the existing ₹60 promotion at subscription checkout (₹2 per delivery in the generated delivery ledger).
- Keep Cow and Buffalo prices distinct even when values happen to match.
- Preserve vendor IDs; do not create duplicate vendor records.
- Canteen Milk Centre is the only canteen milk vendor.
- Purchase price and margin are internal values; customer-facing price is ₹29 / ₹50 per delivery.
- Do not add another delivery fee on top of these customer-per-delivery rates.
- The screenshot's 30-day plan price is the undiscounted base amount; preserve the existing ₹60 off promotion shown on the subscription banner.
- The 500 ml and 1 L screenshot rates are the base prices for all supported 500 ml increments up to 10 L. Larger selections must use the same pack-based formula as the authoritative order and subscription quote RPCs: whole litres × 1 L price, plus the 500 ml price for a half-litre remainder.
- Audit existing pricing tables, CSV imports, quote APIs, subscription checkout and admin screens before designing migrations.
- Seed/migration must be idempotent and tested against a non-production database first.

## F. Implementation and release controls

- [ ] Map every checklist item to source files, database objects, acceptance criteria and tests.
- [ ] Implement in small independently testable phases and commit each phase.
- [ ] Run lint, typecheck, unit tests, build, relevant Playwright E2E and database/RLS/concurrency tests.
- [ ] Use repository-required Node 22.
- [ ] No production migration, production data change, deployment or PR merge without explicit approval.
- [ ] Do not mark any item complete without code and test evidence.
- [ ] Keep this checklist updated with status, commit SHA and test evidence.

## Current implementation notes

Branch: `feat/customer-feedback-corrections`
Review PR: https://github.com/aryankhanstudent19-a11y/Dairybuy1/pull/2
Base: `import/dairybuy-source-audit` (not production)

### Implemented and merged; CI verification passed (2026-11-25)

- PR #2 was marked ready and squash-merged into `import/dairybuy-source-audit`.
- Merge commit: `6d7e3e3fd21d06e1833d199585160e1647e9a62e`.
- Reviewed head: `c212ae0ec73ce8f353f7c24f25ab6f28d8f7c346`.
- GitHub Actions run #62: `verify`, `database-rbac`, and `auth-e2e` all completed successfully.
- Verification included lint, TypeScript, unit tests, production build, disposable local Supabase/RBAC/concurrency regressions, customer authentication/checkout journeys, subscription journeys and mobile touch smoke tests.
- The malformed Playwright URL regex in `e2e/auth.spec.ts:187` was corrected in commit `c212ae0`; the corrected commit passed lint and TypeScript.
- All implementation notes and feature changes below are now merged into the source-import branch, not production.

- Homepage announcement copy says FREE delivery and COD; location strip says Kolkata, West Bengal and retains the configured pincode lookup.
- Fresh Picks copy updated; the redundant pink configurator intro and red Product Catalogue intro were removed while retaining the main headings.
- About heading and second paragraph updated to the exact requested copy.
- Firni product category remains `sweets`; the product page no longer normalizes it into Doi, and homepage discovery links to `/products?category=sweets`.
- Removed the three repetitive homepage sections: Bengali Dairy Favourites, Breakfast Essentials, and Everyday Dairy. Their products remain available in the main catalogue/category discovery.
- Customer-facing "Approved" wording removed from the identified homepage, milk, catalogue, vendor and About copy. Internal database authorization fields and internal identifiers remain unchanged.
- Subscription artwork accessibility labels no longer add the brand name. The actual banner image artwork still needs a clean asset-level edit.
- Password show/hide controls added to login and signup; Playwright coverage added.
- Delivery slots updated in a forward-only migration: morning 8–11 AM, evening 5–9 PM, morning order cutoff midnight on the previous day, evening order cutoff 3 PM, cancellation deadlines 7 AM and 4 PM.
- Cancellation deadline is now shown only beside the cancellation action; general delivery information shows delivery windows and order cutoff only.
- Cart uses final catalogue prices as line prices, no extra delivery fee, and shows subtotal, FREE delivery and total payable. Checkout and order confirmation label a zero delivery fee as FREE.
- Updated 14 vendor/milk-type/pack customer price rows in the application source. Canteen public catalogue prices updated to ₹29 / ₹50.
- Added a forward-only migration that preserves prior vendor-price rows, inserts the 14 new rows, updates Canteen catalogue prices, sets the general delivery fee to zero, updates slot times, and preserves the existing ₹60 30-day subscription promotion shown on the banner; the updated sheet's 30-day prices remain the undiscounted base totals.
- Added unit tests for updated vendor pricing, cart totals, delivery cutoffs, password visibility, and a pgTAP database contract test.

### Still open after PR #2 merge

1. **Subscription banner artwork:** remove only the standalone Dairybuy logo/name from `public/images/banners/Subscription_banner.webp`. The prior retouch was rejected because it introduced visible patch artifacts. Keep the milk products, packaging labels, splash, headline, ₹60 offer, dimensions and overall composition unchanged. This is an asset-level binary replacement, not an alt-text change.
2. **Remaining manual mobile CTA audit:** CI mobile touch smoke tests passed, including hero controls, mobile menu, pincode toggle, configurator quantity, bag quantity/removal and catalogue navigation. The wider manual pass across every homepage CTA and authenticated checkout path is still outstanding; do not equate the smoke suite with exhaustive device QA.
3. **Hosted database release:** hosted dev/production migration remains unperformed. First audit target environment, migration parity, backups and forward-only SQL against hosted dev; do not touch production without a separate explicit approval.
4. **Production deployment and health verification:** not performed. The PR was merged only into `import/dairybuy-source-audit`, not the production branch. Confirm production branch strategy, Hostinger/Vercel deployment target, secrets, DNS and rollback plan before any release.

### Release evidence

- PR #2: https://github.com/aryankhanstudent19-a11y/Dairybuy1/pull/2 — merged.
- Squash merge commit: `6d7e3e3fd21d06e1833d199585160e1647e9a62e`.
- CI run #62: https://github.com/aryankhanstudent19-a11y/Dairybuy1/actions/runs/45626383904 — `verify`, `database-rbac` and `auth-e2e` all successful.
- Checklist status update commit: `711743e8cfa1d7a3c780e593f2dad631ae21f7ce`.
- Hosted migrations and production deployment were not executed.



## Status reconciliation — 2026-11-25 (after PR #2 and performance work)

The checkboxes above are the original acceptance checklist. The evidence below is the current status; a generated local image is not counted as an asset replacement until the binary in `public/images/banners/Subscription_banner.webp` is replaced and verified in a preview.

### Screenshot groups 1–10 — homepage/content

| Screenshot item | Status | Evidence / remaining work |
|---|---|---|
| Announcement strip: FREE delivery + COD | Complete in source | PR #2; isolated CI passed |
| Kolkata location strip + pincode validation | Complete in source | PR #2; configured service-area validation retained |
| Remove top-strip morning/evening wording | Complete in source | PR #2 |
| Fresh Picks supporting copy | Complete in source | PR #2 |
| Milk configurator quantity, price, Add to Bag | Partially verified | Existing E2E and mobile tests pass; complete manual mobile interaction/price visual audit still required |
| Subscription banner remove standalone logo/name | Artwork generated, repo replacement pending | New local WebP is brand-name-free, 1774×887; must replace exact repository asset path and verify preview |
| Remove three repetitive homepage sections | Complete in source | PR #2; products remain in catalogue |
| Remove redundant coloured intro lines | Complete in source | PR #2 |
| About heading and exact paragraph | Complete in source | PR #2 |
| Firni separate from Doi | Complete in source | PR #2; sweets category retained |
| Remove customer-facing “Approved” wording | Complete for audited copy | PR #2; run final full-site copy scan |
| Remove redundant category/product sections | Complete in source | PR #2 |
| Keep important products/catalogue records | Complete in source | PR #2; catalogue/database tests passed |

### Screenshot groups 11–12 — cart and checkout

- Customer-per-delivery milk prices and free delivery: source migration and 14/14 isolated pgTAP assertions passed.
- Cart line prices, FREE delivery and payable total: implemented in PR #2 and covered by checkout/database regression.
- Authoritative server-side price validation, COD idempotency and inventory locking: isolated database and E2E regressions passed.
- Hosted Dev and Production are still wrong: only 7/14 target price rows match, delivery fee components remain nonzero, Canteen catalogue remains ₹38/₹60 instead of ₹29/₹50. Do not mark live pricing complete.

### Screenshot 13 — authentication, mobile and concurrency

- Password show/hide: implemented in PR #2 and covered by CI.
- Mobile hit areas and tap navigation: existing dedicated smoke suite passed 7/7 in CI.
- New tap-to-visible-state budget: added at 500 ms; new CI result pending.
- Two-customer RLS isolation, inventory race and COD order idempotency: isolated database regression passed.
- Manual device audit across every CTA, authenticated cart and checkout remains open.

### Delivery policy and subscription pricing

- Source migrations set morning 8–11 AM, evening 5–9 PM, midnight morning-order cutoff, 3 PM evening-order cutoff, and 7 AM / 4 PM cancellation deadlines.
- The exact 14 milk pricing records, 7-/30-day base arithmetic, ₹29/₹50 Canteen prices, ₹60 monthly promotion and free delivery all pass isolated regression.
- Hosted Dev/Production do not yet match these source values. Migration-history parity, function diff, backup and rollback plan are required before applying to hosted Dev.

### Performance and speed

- Server-side public catalogue/vendor caching, 15-second ISR/cache policy, anonymous auth-refresh bypass, 500 ms mobile interaction assertions, and a 100-concurrent-connection Autocannon workflow have been added to the source branch.
- The load benchmark has not yet passed; do not claim 100 concurrent visitors are proven fast until its CI output is reviewed.
- Lighthouse/Core Web Vitals, real Android profiling and stepped 10/25/50/100 load testing remain outstanding.

### Release blockers

1. Replace the banner binary at `public/images/banners/Subscription_banner.webp` and visually verify it.
2. Pass the pending CI run for caching, mobile interaction and API contract changes.
3. Pass the new 100-concurrent-connection load workflow; tune any route that exceeds p95/error/throughput budgets.
4. Complete full screenshot/device manual audit.
5. Reconcile hosted Dev migration history and live price/slot/function drift; take backup and prepare rollback before any hosted Dev migration.
6. Verify Dev prices, cart, checkout, COD, subscription quote and delivery scheduler after migration.
7. Merge the source-import PR only after CI and review; the full app is still not the default `main` source.
8. Production deployment/health check is a separate release step; no Production migration or deployment has been performed.


## Superseding status reconciliation — 2026-11-29

This section supersedes the older 2026-11-25 hosted-environment and release-status snapshot above. Earlier notes are retained as historical evidence, not as current live-state claims.

### Source and branch status

- Canonical repository is now aryankhanstudent19-a11y/Dairybuy1; current main is a complete application branch, not the earlier source-import-only state.
- PRs #1–#23 are closed. 21 were merged; PR #3 (mobile CTA) and PR #5 (admin operations home) closed without merge. PR #5 was superseded by the identical admin operations home already present on main. Mobile touch target improvements and smoke coverage are present on current main through later merged changes.
- Main includes the customer feedback corrections, admin customer directory/detail/activity, inventory operations, subscription vendor-change flow, migration audits, performance improvements, and customer delivery cutoff display.
- The actual subscription banner binary still needs the logo/name retouch. Accessibility labels are not a substitute for editing the image asset.
- Manual mobile review across every CTA, navigation path, authenticated cart and checkout on a physical device remains open. CI mobile smoke tests are not exhaustive manual device QA.

### Current hosted data — read-only audit

- Production and Development each report 67 migration records. Main has 68 migration files.
- Production is an exact 67-version prefix of main and is missing only 20261128090000.
- Development has a migration timestamp mismatch: it has 20261127145811_customer_activity_events where main/Production have 20261127165343_customer_activity_events. The old branch and current main customer-activity migration files have the same Git blob SHA, but the Dev ledger's stored migration-body hash is 346b16a523e8347230622a61e45eafa6 versus Production's canonical 17af3ab45744d2e39484b48eaa5a18bd. The Dev and Production table columns, constraints, indexes, ACL, RLS policies and realtime publication match; the table comment differs. Treat this as a migration-ledger/content mismatch, not a simple timestamp alias. A guarded repair should mark the old Dev version reverted, apply the canonical migration idempotently, then apply the corrected cutoff migration and verify exact parity.
- Production currently has 14 current vendor-price rows matching the approved customer rates and zero additional delivery fee. Canteen catalogue variants are ₹29 and ₹50 and are orderable. The older 7/14 live-price discrepancy note above is no longer current.
- Production has 12 active products, 22 orderable variants, 4 approved/order-enabled vendors, 42 vendor-price history rows and 22 inventory rows. All 22 inventory rows currently have available_stock=0. Do not invent physical quantities. Resolve whether Pro inventory is physically counted stock or a vendor-backed/unlimited-supply mode with proper reservation/fulfilment rules before changing availability.
- Production delivery windows are 08:00–11:00 and 17:00–21:00. Cancellation deadlines are correctly 07:00 and 16:00. The currently applied order cutoffs are incorrectly 07:00 and 16:00; the approved order cutoffs are midnight at the start of the morning delivery day and 15:00 for evening.
- The pending 20261128090000 migration was found to contain the wrong 07:00/16:00 order cutoffs. This branch corrects it to 00:00/15:00, updates the delivery-time, delivery-config, API and pgTAP regression tests, and clarifies the customer-facing morning label as “midnight before delivery day”. This correction must pass CI and be merged before any hosted application of that migration.
- Production leaked-password protection is disabled. Enable it in Supabase Auth before public launch.
- The Hostinger production Node.js environment did not contain CRON_SECRET, and its Hostinger cron-job list was empty. Subscription delivery scheduling is not production-configured.
- Hostinger currently deploys the legacy saif2345955/DairyBuy repository at commit 5599ac2a9a6e1c2f4cb4a13b927d32583984f7a9. Its dependency scan reports next 16.4.3 and minimatch 10.2.6. The canonical repository lockfile resolves next 16.4.6 and minimatch 11.0.9; this newer source has not yet been deployed to Hostinger.
- Hostinger's only connected GitHub installation is account saif2345955. The private canonical repository belongs to aryankhanstudent19-a11y and requires Hostinger GitHub authorization before deployment.
- dairybuy.com is active in the same Hostinger account with SSL and CDN enabled. A registrar/domain transfer is unnecessary; use a temporary staging website first and preserve the existing website for rollback until the final cutover.

### Performance evidence

- The 100-concurrent-connection Autocannon workflow passed on 2026-11-28 (run 46144366546).
- It exercised /, /products, /milk, /api/catalogue and /api/vendors/milk against a production build and isolated local Supabase.
- The CI budget was p97.5 <= 2500 ms, at least 10 requests/second, and zero errors, timeouts or non-2xx responses. This is CI benchmark evidence, not a live Hostinger traffic benchmark.

### Remaining release blockers

1. Merge the corrected order-cutoff migration and regression coverage only after CI is green.
2. Reconcile Dev's identical customer-activity migration timestamp using a guarded migration-history repair; then validate Dev's remaining pending cutoff migration.
3. Apply the corrected cutoff migration to hosted Dev and verify 00:00/15:00 order cutoffs plus 07:00/16:00 cancellation deadlines.
4. Obtain explicit approval before applying the corrected migration to Production.
5. Enable Supabase leaked-password protection.
6. Resolve Pro inventory supply semantics and record only verified physical stock or implement an approved vendor-backed supply model.
7. Add CRON_SECRET in Hostinger without replacing masked existing variables; configure and verify the Hostinger UTC cron job.
8. Authorize Hostinger's GitHub app for aryankhanstudent19-a11y/Dairybuy1.
9. Finish the subscription banner binary edit and physical-device manual QA.
10. Deploy the canonical main commit to a temporary Hostinger staging site, verify all launch journeys, then perform the dairybuy.com cutover with backup and rollback ready.

No Production database migration, production data write, Hostinger DNS change, old-site deletion or canonical production deployment was performed in this audit.
