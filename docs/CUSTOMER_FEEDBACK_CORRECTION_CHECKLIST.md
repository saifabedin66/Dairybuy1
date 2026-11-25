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
- 30-day total = customer price per delivery × 30.
- Keep Cow and Buffalo prices distinct even when values happen to match.
- Preserve vendor IDs; do not create duplicate vendor records.
- Canteen Milk Centre is the only canteen milk vendor.
- Purchase price and margin are internal values; customer-facing price is ₹29 / ₹50 per delivery.
- Do not add another delivery fee on top of these customer-per-delivery rates.
- Only 500 ml and 1 L subscription rates are approved in this feedback. Other quantities require verified existing price records or must remain unavailable for subscription until confirmed.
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

Initial changes on `feat/customer-feedback-corrections`:
- Location strip copy updated to "Kolkata, West Bengal"; existing pincode API validation retained.
- About heading and second paragraph updated to exact requested copy.
- Subscription banner accessibility labels no longer inject the brand name; the actual image artwork still needs a separate asset edit.
- Homepage announcement and Fresh Picks copy updated; configurator eyebrow simplified and "approved vendor" removed from that paragraph.

These are partial UI/content changes only. The full checklist remains open until each item is implemented and verified.
