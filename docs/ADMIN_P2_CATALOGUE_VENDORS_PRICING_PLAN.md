# Dairybuy Admin P2 — Catalogue, Vendors & Pricing

**Status:** Implementation complete; final CI and regression evidence pending  
**Repository:** `aryankhanstudent19-a11y/Dairybuy1`  
**Branch:** `feat/admin-p0-p8`  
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

Existing schema already models categories, products, variants, image URLs, vendors, vendor-product mappings and effective-dated vendor prices. P2 extends this schema rather than creating parallel catalogue tables.

Existing storefront integration:
- `public_catalogue` view feeds `catalogue-db-service.ts`.
- `vendor-db-service.ts` reads approved vendors, active vendor-product mappings and current effective vendor-price rows.
- Milk price display uses `total_customer_delivery_paise`; vendor base rate and delivery component remain separately represented.
- Product presentation images use `product_images` when present, retaining the existing static image fallback.
- The Admin shell links Overview, Orders, Subscription Deliveries, Inventory, Customers, Catalogue, Vendors and Pricing.

## 2. Pricing contract and safety findings

The latest customer-approved pricing migration (2026-11-25) supersedes earlier delivery-fee notes:
- Milk customer-facing price is the final per-delivery price.
- Delivery is FREE; current `vendor_prices.delivery_fee_paise` is zero and `total_customer_delivery_paise = price_per_delivery_paise`.
- The current approved dataset contains 14 active rate rows. Older historical versions may contain non-zero delivery fees; they are retained for history and must not be reactivated or applied to new orders.
- 7-day and 30-day plan base totals are the per-delivery customer price multiplied by 7 / 30. The quote flow separately applies the approved ₹60 30-day promotion.
- Non-milk product selling price remains the final catalogue price (purchase price + sheet component); checkout snapshots that final price with zero extra delivery fee.
- Order and subscription price snapshots remain immutable after checkout.
- Monetary values remain integer paise in database operations.

The one-time COD implementation that sets the order delivery total to zero is intentional, not a bug. P2 preserves that contract. New vendor rates reject non-zero delivery-fee values; historical non-zero fee rows remain historical data and are not rewritten.

## 3. Authorization and audit constraints

- Every Admin page and Server Action independently calls the shared server-only Admin authorization guard.
- Never use a service-role client for Admin mutations.
- Existing catalogue/vendor/pricing RLS policies use `has_staff_permission(...)`; the P0 migration makes the private authorization helper enforce the verified primary Admin identity.
- Every sensitive create/update/activate/deactivate/rate change calls `write_admin_audit_log` with safe before/after snapshots. Secrets and credentials must not be included.
- No customer-facing Admin write path, public Admin signup or staff-permission matrix.
- Prefer deactivation/archival over destructive deletes when products, variants, vendors or prices are referenced by orders/subscriptions.

## 4. Implementation sequence and evidence

### P2.1 — Catalogue management
- Admin category, product, variant and image-management views are implemented.
- Existing fixed category taxonomy is retained; new category IDs require a separate type/route taxonomy expansion.
- Product create/update, active state, orderability and display ordering are supported with server-side validation.
- Existing product and variant IDs are preserved; SKU product/pack identity and product type are immutable.
- Product image records are connected to the public catalogue with static fallback retained.
- The Admin image form intentionally accepts local `/images/` asset paths only. External HTTPS URLs and uploads are not supported by this form; copy now matches server validation.
- Primary image selection uses an atomic, audited database RPC.

### P2.2 — Vendor and mapping management
- Admin vendor directory and vendor detail/editor are implemented.
- Approval and ordering-enabled flags are separate controls.
- Vendor-product/milk-type mappings are managed without vendor Auth accounts or seller portals.
- Cow/buffalo use milk vendors; canteen milk is restricted to the single canteen vendor arrangement.
- Vendor type is immutable after mappings exist.
- Ordering enablement checks active compatible mappings and current 500 ml + 1 L rates.

### P2.3 — Pricing and customer preview
- Current and historical vendor-rate views show effective-from/effective-to history.
- Immediate rate changes atomically close the previous current row and create a new effective row.
- Database calculates 7-day and 30-day base totals in integer paise and audits each rate change.
- New rates enforce FREE delivery; historical non-zero fee rows are not normalized, overwritten or reactivated.
- Future-dated activation remains gated until a reliable scheduler is configured; the UI does not imply a manually entered timestamp will activate automatically.
- The 30-day ₹60 promotion is shown separately from the base 30-day rate total.

### P2.4 — Integration and exit gate
- Admin navigation and responsive routes are integrated.
- Public catalogue continues to read active/orderable products and current effective rates.
- Unit tests cover database-managed image precedence and static fallback.
- The P2 pgTAP test now exercises the real price replacement transaction: old-row closure, new current row, 7/30-day totals, FREE delivery, unique current row, audit event, atomic primary-image switch, and customer denial.
- The P2 pgTAP fixture is disposable and transaction-rolled-back. It must run only in the isolated local Supabase CI stack.
- Final exit evidence required: lint, TypeScript, unit tests, database/RLS regression, Auth E2E, storefront performance and production build all green on the final PR head.

## 5. Explicit exclusions

- No production or hosted Dev database writes as part of this phase.
- No DNS, Hostinger settings, deployment or merge.
- No fabricated inventory values or automatic zero-stock override.
- No payment gateway, refund, delivery dispatch or subscription lifecycle changes beyond pricing regression coverage.
- No vendor login, vendor app, seller marketplace or staff sub-roles.
- No notification implementation.
- No future-dated vendor-rate scheduler.

## 6. Open engineering gates

1. Run the expanded P2 pgTAP behaviour test on the disposable local Supabase stack and fix any schema/fixture issues it reveals.
2. The isolated Auth E2E workflow provisions a disposable, confirmed primary Admin identity using the local Supabase service key, grants the single Admin role in the disposable database, and runs a browser journey that updates product metadata and vendor contact details, then opens Pricing. The test is included in the lint and browser-test runs. No production credentials or hosted database are used.
3. Verify final PR-head CI after all changes.
4. Keep hosted Dev/Production databases read-only until the owner separately authorizes a migration operation.
