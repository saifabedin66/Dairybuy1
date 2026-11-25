# Dairybuy Hosted Environment Audit — 2026-11-25

## Scope and safety

Read-only audit of Supabase projects:
- Dev: `Dairybuy-dev` (`xdtdryvccuflkrogvtdo`)
- Production: `Dairybuy-production` (`wjnzlacgihdihqnrbflx`)

No SQL writes, migrations, data changes, project setting changes, deployment, or branch merge were performed during this audit.

## Migration history comparison

- Dev records 59 migrations.
- Production records 61 migrations.
- Dev-only history version: `20261124154204 restrict_public_vendor_contact_data`.
- Production-only history versions:
  - `20261122170000 first_order_250ml_offer_foundation`
  - `20261122173000 cod_first_order_offer_and_milk_stock_policy`
  - `20261124154212 restrict_public_vendor_contact_data`

The vendor-contact migration appears to have a timestamp mismatch: Dev records 20261124154204; Production records 20261124154212. The repository source file uses the Dev timestamp. Do not run migration repair until the actual applied SQL and schema state are reconciled.

## First-order 250 ml offer drift

Both projects contain the three first-order offer tables, two complimentary 250 ml SKU rows, and the selection/release functions. However:
- Dev migration history does not record the two offer migrations.
- Production records both offer migrations.
- Dev offer config: `is_enabled=false`, max claims 100.
- Production offer config: `is_enabled=true`, max claims 100.
- Dev and Production `private.create_cod_order(uuid,uuid,date,uuid,text)` definitions have different MD5 hashes.
- The selection and release function hashes match between environments.

This is a substantive code/config difference, not merely a migration-history label. Do not enable/disable the offer or replace the COD function until a source-to-live function diff and business confirmation are completed.

## Customer feedback pricing and delivery migration is not applied

Neither hosted environment records the three customer-feedback migrations:
- `20261125100000_customer_feedback_milk_pricing_and_delivery_rules`
- `20261125110000_cod_final_catalogue_price_free_delivery`
- `20261125120000_free_delivery_cart_price_snapshot`

Read-only validation against the 14 target customer price rows returned the same results in both environments:
- 14 target current rows exist.
- Only 7 of 14 match the approved screenshot price amounts.
- All 14 violate the intended free-delivery per-row contract (fee is nonzero and/or total does not equal per-delivery price).
- Canteen catalogue variant final prices remain ₹38 (500 ml) and ₹60 (1 L), not the approved ₹29 / ₹50.

The general `delivery_fee_paise` setting is already `0`, but the vendor price rows and catalogue variants are not reconciled. A zero global setting does not prove customer line pricing is correct.

## Delivery-slot mismatch

Live slot records differ from the customer-feedback migration:
- Dev morning: 08:00–11:00, cutoff 07:00, cancellation 07:30.
- Production morning: 09:00–12:00, cutoff 07:00, cancellation 07:30.
- Both environments evening: 16:00–19:00, cutoff 16:00, cancellation 16:30.

The customer-feedback migration specifies:
- Morning 08:00–11:00; order cutoff 00:00; cancellation deadline 07:00.
- Evening 17:00–21:00; order cutoff 15:00; cancellation deadline 16:00.

Therefore neither hosted environment currently matches the customer-approved delivery/cancellation contract.

## Security Advisor findings (both environments)

The same findings were returned for Dev and Production:
- 9 tables have RLS enabled but no policies. These may be intentional service-role-only internal tables, but verify grants and access paths before adding policies.
- 3 exposed SECURITY DEFINER RPCs are callable by authenticated users: `cancel_customer_cod_order`, `create_cod_order`, and `transition_one_time_cod_order`. These may be intentional transaction boundaries; review their wrappers, ownership checks, search_path, and grants before changing them.
- Leaked-password protection is disabled in Supabase Auth.

Do not blindly add permissive RLS policies or revoke transaction RPC execution. Review each intended caller and service boundary first.

## Release recommendation

1. Reconcile the Dev migration-history mismatch with actual schema/function definitions.
2. Restore a single canonical migration history for the vendor-contact restriction without re-running already-applied SQL.
3. Review the first-order 250 ml offer COD function diff and confirm whether Production's enabled state is intended.
4. Test the three customer-feedback migrations on an isolated disposable Supabase database using the exact current migration chain.
5. Verify the 14 price rows, canteen final prices, cart snapshots, COD totals, slot cutoffs, subscription quotes, and scheduler behavior.
6. Apply to hosted Dev only after the above passes and a current backup/rollback plan is confirmed.
7. Production migration and production deployment remain a separate explicitly approved release step.

## Related application verification

- Customer correction PR #2 merged into `import/dairybuy-source-audit` at `6d7e3e3fd21d06e1833d199585160e1647e9a62e`.
- Mobile CTA improvements and added Playwright test are present on `import/dairybuy-source-audit` at `a91b317875d10d7b1bcd95ce0be7b08dd3f270d2`.
- GitHub Actions run #69: verify, database-rbac, auth-e2e all passed for that source-branch head.
- PR #3 was closed because its proposed changes were already present on the base branch; it was not merged.
- The open PR #1 targets `main`; it has not been merged by this audit.

## Regression evidence from isolated CI run #69

Commit under test: `a91b317875d10d7b1bcd95ce0be7b08dd3f270d2`.

The workflow starts a disposable local Supabase stack with no hosted project ref, remote flag, or production credentials. The customer-feedback pricing pgTAP suite ran against `127.0.0.1:54322` and passed all 14 assertions:
- Exactly 14 current milk price rows.
- All rows use zero extra delivery fee and exact 7-/30-day arithmetic.
- Representative Healthy Haryana, VIP Pure, Ghosh Dairy and Canteen rates.
- Canteen public catalogue final prices ₹29 and ₹50.
- Both delivery windows, order cutoffs and cancellation deadlines.
- ₹60 monthly subscription promotion and ₹2/day delivery discount.
- COD final-price snapshots and cart snapshot trigger contract.

The suite is transactional and ends with `ROLLBACK`; the disposable local stack was stopped after the job. This validates the repository migration chain and expected pricing contract in isolation; it does not apply those migrations to hosted Dev or Production.

Mobile Playwright regression passed twice in the same isolated local-stack workflow:
- Full authenticated journey suite: 18 tests passed, including all mobile touch tests.
- Dedicated `e2e/mobile-touch-smoke.spec.ts`: 7 tests passed, including 44px hero/menu/bag/milk controls, tap behavior, and homepage catalogue/milk/vendor navigation.
- Subscription checkout: 2 tests passed.

The full run #69 jobs `verify`, `database-rbac`, and `auth-e2e` all concluded successfully. Run #69 was executed for commit `a91b317...`; this audit document was committed afterward, so the documentation-only follow-up commit itself has not been re-run through CI.
