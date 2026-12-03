# Dairybuy Admin P2 — Catalogue, Vendors & Pricing

**Status:** In progress — P2.1 catalogue, P2.2 vendors, and P2.3 immediate pricing controls implemented; P2.4 final CI and regression review pending  
**Repository:** `aryankhanstudent19-a11y/Dairybuy1`  
**Branch:** `feat/admin-p0-p8`  
**Base commit before P2:** `74b14044a66665cec96c17e81b363bfd75b37fbe`  
**PR:** #36 (remain open; do not merge before P8)  
**Scope:** Admin catalogue, vendor and pricing control; preserve storefront and checkout contracts.

## 1. Verified starting point

Read-only inspection of Supabase Dev (`xdtdryvccuflkrogvtdo`) found:

| Table | Rows |
|---|---:|
| categories | 7 |
| products | 12 |
| product_variants | 24 |
| product_images | 12 |
| vendors | 4 |
| vendor_products | 7 |
| vendor_prices | 42 |
| inventory | 22 |

Existing schema already models categories, products, variants, image URLs, vendors, vendor-product mappings and effective-dated vendor prices. P2 must extend this schema rather than create parallel catalogue tables.

Existing storefront integration:
- `public_catalogue` view feeds `catalogue-db-service.ts`.
- `vendor-db-service.ts` reads approved vendors, active vendor-product mappings and current effective vendor-price rows.
- Milk price display uses `total_customer_delivery_paise`; vendor base rate and delivery component remain separately represented.
- Product presentation images are currently mapped in application code; `product_images` is not yet the source used by the storefront mapper.
- The Admin shell now links Overview, Orders, Subscription Deliveries, Inventory, Customers, Catalogue, Vendors and Pricing.

## 2. Pricing contract and safety findings

The latest customer-approved pricing migration (2026-11-25) supersedes earlier delivery-fee notes:
- Milk customer-facing price is the final per-delivery price.
- Delivery is FREE; current `vendor_prices.delivery_fee_paise` is exactly zero and `total_customer_delivery_paise = price_per_delivery_paise`.
- The current approved dataset contains 14 active rate rows. Older historical versions may contain non-zero delivery fees; they are retained for history and must not be reactivated or applied to new orders.
- 7-day and 30-day plan base totals are the per-delivery customer price multiplied by 7 / 30. The quote flow separately applies the approved ₹60 30-day promotion.
- Non-milk product selling price remains the final catalogue price (purchase price + sheet component); checkout snapshots that final price with zero extra delivery fee.
- Order and subscription price snapshots remain immutable after checkout.
- Monetary values remain integer paise in database operations.

The one-time COD implementation that sets the order delivery total to zero is intentional, not a bug. The November 25 pricing migration explicitly supersedes the earlier order-level delivery-fee calculation and the database regression test asserts FREE delivery. P2 must preserve that contract, add regression coverage for it, and reject any new non-zero delivery-fee value unless the owner separately changes the business policy.

Read-only Dev inspection found 42 total vendor-price versions, of which 14 are current; current rates have zero delivery fee. The older non-current rows include historical non-zero fee values. Do not normalize, overwrite, backfill or reactivate those historical rows.

## 3. Authorization and audit constraints

- Every Admin page and Server Action must independently call the shared server-only Admin authorization guard.
- Never use a service-role client for Admin mutations.
- Existing catalogue/vendor/pricing RLS policies use `has_staff_permission(...)`; the P0 migration makes the private authorization helper enforce the verified primary Admin identity. P2 must prove this behaviour in the disposable/local Supabase CI stack.
- Every sensitive create/update/activate/deactivate/rate change must call `write_admin_audit_log` with safe before/after snapshots. Do not include secrets or credentials.
- No customer-facing Admin write path, public Admin signup or staff-permission matrix.
- Prefer deactivation/archival over destructive deletes when products, variants, vendors or prices are referenced by orders/subscriptions.

## 4. Implementation sequence

### P2.1 — Catalogue management
- Add Admin category, product, variant and image-management views.
- Support updates to the approved fixed category taxonomy, product create/update, active/inactive state, orderable state and display ordering. New category IDs require a separate type/route taxonomy expansion.
- Validate identifiers, slugs, text lengths, pack sizes, product type and non-negative paise values server-side.
- Preserve existing product IDs and variant IDs; do not regenerate identifiers referenced by carts, orders, subscriptions or inventory.
- Add tests for validation, authorization, audit invocation and non-destructive deactivation.
- Integrate stored product image metadata into the public catalogue only after proving current image URL fallback behaviour.

### P2.2 — Vendor and mapping management
- Add Admin vendor directory and vendor detail/editor.
- Support approval and ordering-enabled flags as separate controls.
- Manage vendor-product/milk-type mappings without creating vendor Auth accounts or seller portals.
- Enforce vendor type rules: cow/buffalo use milk vendors; canteen milk remains the single canteen vendor arrangement.
- Audit every mapping and vendor state change.

### P2.3 — Pricing and customer preview
- Add current and historical vendor-rate views with effective-from/effective-to history.
- Apply immediate rate changes atomically in integer paise; close the previous current row and prevent overlapping current rows.
- Calculate 7-day and 30-day stored totals in the database and audit every rate change.
- Enforce FREE delivery on new rates. Preserve historical non-zero fee rows without rewriting or reactivating them.
- Future-dated activation remains gated until a reliable scheduler is configured; do not present a manually entered timestamp as an automatic schedule.
- Show the 30-day ₹60 promotion separately from the base 30-day rate total.
- Add unit, database and regression tests for 500 ml, 1 L, fractional litres, multi-pack quantities, mixed vendor carts, effective-dated history and plan totals.

### P2.4 — Integration and exit gate
- Add Admin navigation links and responsive route coverage.
- Ensure public catalogue and milk selector continue to read only active/orderable products and current effective rates.
- Verify anonymous/customer cannot mutate catalogue, vendors, mappings, images or rates.
- Verify the primary Admin can perform intended operations through the database policies/RPCs.
- Run lint, TypeScript, unit tests, database/RLS regression, Auth E2E, storefront E2E/performance and production build.
- Review migration diff and CI evidence; keep PR #36 open and unmerged.

## 5. Explicit exclusions

- No production or hosted Dev database writes as part of this phase.
- No DNS, Hostinger settings, deployment or merge.
- No fabricated inventory values or automatic zero-stock override.
- No payment gateway, refund, delivery dispatch or subscription lifecycle changes beyond pricing regression coverage.
- No vendor login, vendor app, seller marketplace or staff sub-roles.
- No notification implementation.

## 6. Open engineering gates

1. Validate the new forward migration against the disposable local Supabase stack in CI; do not rewrite migration history.
2. Keep the hosted Dev/Production databases read-only until the owner separately authorizes a migration operation.
3. Preserve the November 25 FREE-delivery regression and immutable order-item snapshot constraints; do not restore the superseded fee-once calculation.
4. Future-dated vendor-rate activation remains deferred until a reliable scheduler is configured.
