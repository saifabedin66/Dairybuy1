# Dairybuy Admin P2 — Catalogue, Vendors & Pricing

**Status:** In progress — audit complete, implementation plan locked  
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
- The Admin shell currently links Overview, Orders, Subscription Deliveries, Inventory and Customers. Catalogue, Vendors and Pricing routes are absent.

## 2. Pricing contract and safety findings

The approved business contract to preserve:
- Milk charge is based on the selected vendor rate and requested litres.
- A delivery fee is applied once to the applicable cart/order, not once per pack or cart line.
- For a mixed cart, use the highest applicable delivery fee once for the order.
- Subscription delivery pricing uses the applicable per-delivery price and the selected 7-day/30-day plan.
- Order and subscription price snapshots remain immutable after checkout.
- Monetary values remain integer paise in database operations.

Read-only Dev inspection found vendor-price delivery fees ranging from ₹0 to ₹9. Existing current rows include zero-fee entries; historical rows include ₹4–₹9 values. Do not normalize, overwrite or backfill these values without a separately reviewed pricing migration.

A code/database contract discrepancy needs a regression fix:
- The subscription quote implementation aggregates the greatest line delivery fee and multiplies it by the plan's delivery days.
- The one-time COD database function reads vendor delivery fees but resets the order-level delivery total to zero before persisting the order. This appears to discard the selected fee.
- P2 must add a regression test and a reviewed forward migration for the one-time fee rule. Do not patch historical migrations or apply a hosted migration during branch development.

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
- Support create/update, active/inactive state, orderable state and display ordering.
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
- Add current and scheduled vendor-rate views with effective-from/effective-to history.
- Support validated rate scheduling in integer paise; prevent overlapping/ambiguous current rates for a vendor + variant + milk type.
- Preview the customer-facing per-delivery and 7-day/30-day amounts using the same authoritative calculation helpers as storefront/checkout.
- Keep delivery fee separately visible and preserve the highest-applicable-fee-once rule.
- Add unit, database and regression tests for 500 ml, 1 L, fractional litres, multi-pack quantities, mixed vendor carts, scheduled rates and plan totals.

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

1. Generate the new forward migration through the Supabase CLI migration workflow; do not invent a migration filename or rewrite migration history.
2. Keep the hosted Dev/Production databases read-only until the owner separately authorizes a migration operation.
3. Confirm the one-time delivery-fee regression against existing SQL tests and immutable order-item snapshot constraints before accepting the change.
