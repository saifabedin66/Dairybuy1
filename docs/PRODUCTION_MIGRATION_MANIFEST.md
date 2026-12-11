# Dairybuy Production Migration Manifest — Historical Snapshot

> This file is retained as historical audit evidence. Its migration counts, source baseline, repository path, delivery policy and hosted-ledger observations are not current deployment facts. Do not use this document to infer present Dev/Production parity or authorize a migration/ledger repair. Generate the ordered manifest from the exact current `main` commit and obtain fresh read-only environment evidence.

**Historical source repository:** `editorsasaQs/Dairybuy1` (superseded; current canonical repository: `saifabedin66/Dairybuy1`)  
**Original source baseline:** `main` at `4bbf3ae06a6d6b0f16541ff3f9f377f623fe75fb`; COD-only hardening authored on `cod-only-launch-guard-20261122`.  
**Historical audit scope:** 56-file baseline plus launch migrations #57–#58. The 63-file manifest below is historical and is not a production deployment manifest.  
**Historical database state:** All counts and environment findings below are historical snapshots, superseded by the 2026-12-04 read-only ledger comparison in `docs/HOSTINGER_PRODUCTION_RELEASE_CHECKLIST.md`.  
**Current decision:** Do not use the 58-file or 63-file counts below, or any historical Production-empty claim. On 2026-12-04, canonical `main` contained 71 SQL migration files, Dev had 67 ledger records and Production had 70. Exact SQL-body and schema reconciliation remain release blockers; see the current Hostinger release checklist.

## 1. Repository ↔ Development ledger reconciliation

- Historical count: 58. Current source tree count as of 2026-11-25: 63 migration SQL files. The five additional files are listed below, but their hosted application status and dependency/function effects must be reconciled before deployment.
- The latest environment audit reports 61 versions in each hosted ledger, not 58. One vendor-contact migration timestamp differs between Dev and Production; do not repair migration history until the applied SQL and resulting schema are reconciled.
- Migration #57 is applied and verified on Development. Migration #58 removes unnecessary SECURITY DEFINER from two public RPCs; its Dev ledger entry is `20261122124200_security_definer_advisor_cleanup`.
- The old statement that Production had an empty migration ledger is superseded and must not be relied on.
- Apply order is the lexicographic/timestamp order below. Do not reorder, squash, or skip migrations.

## 2. Ordered migration manifest

1. `20261105152416_phase4_schema.sql`
2. `20261105170122_phase4_seed.sql`
3. `20261105170726_phase4_rls.sql`
4. `20261105170948_phase4_1_confirmed_csv_catalogue.sql`
5. `20261105171102_phase4_2_security_config_hardening.sql`
6. `20261105171227_phase5_auth_provisioning.sql`
7. `20261105192022_enable_pgtap_testing.sql`
8. `20261105203738_restrict_public_variant_cost_access.sql`
9. `20261105205145_public_catalogue_safe_view.sql`
10. `20261106000835_phase4_3_security_hardening.sql`
11. `20261106000950_phase4_4_private_staff_helpers.sql`
12. `20261106113620_phase4_2_authenticated_cart_persistence.sql`
13. `20261108184511_sensitive_table_grants_hardening.sql`
14. `20261108185748_rls_customer_isolation_hardening.sql`
15. `20261108192348_customer_admin_only_authorization.sql`
16. `20261108201234_optimize_rls_auth_initplans.sql`
17. `20261108202047_index_unindexed_foreign_keys.sql`
18. `20261108203804_split_overlapping_rls_write_policies.sql`
19. `20261110161353_phase2_csv_authoritative_pricing.sql`
20. `20261110162034_enforce_subscription_discount_policy.sql`
21. `20261112095741_remove_unpriced_milk_vendors.sql`
22. `20261113133627_phase4_3_1_address_defaults.sql`
23. `20261113230818_phase_4_4_1_order_schema_contract.sql`
24. `20261114014841_phase_4_4_2_transactional_cod_order_rpc.sql`
25. `20261114035144_phase4_4_4_customer_order_cancellation.sql`
26. `20261114040922_phase4_4_5_order_fulfillment_transition.sql`
27. `20261114065440_phase4_4_6_2_immutable_delivery_address_snapshot.sql`
28. `20261114072429_phase4_4_6_3_customer_delivery_confirmation.sql`
29. `20261115131246_phase4_4_6_4_milk_inventory_sku_reservation.sql`
30. `20261115131304_phase4_4_6_5_inventory_reservation_reconciliation.sql`
31. `20261115131309_phase4_5_1_cod_cash_collection_recording.sql`
32. `20261115131315_phase4_5_2_cod_cash_collection_review.sql`
33. `20261115131320_phase4_5_3_cod_reconciliation_financial_reports.sql`
34. `20261115131325_phase5_subscription_pending_payment_status.sql`
35. `20261115131330_phase5_subscription_quote_and_payment_intent.sql`
36. `20261115131335_phase5_subscription_lifecycle_controls.sql`
37. `20261115131351_phase5_subscription_delivery_generation_and_operations.sql`
38. `20261115131354_phase5_5_pause_reservation_release.sql`
39. `20261115131358_phase5_6_subscription_per_delivery_cod.sql`
40. `20261115131401_phase5_7_admin_customer_delivery_confirmation.sql`
41. `20261115131405_phase4_6_1_physical_stock_ledger_receiving_adjustments.sql`
42. `20261118024522_finalize_customer_delivery_windows_8_11_4_7.sql`
43. `20261118031125_line_level_delivery_pricing.sql`
44. `20261118031208_fix_sync_active_cart_delivery_fee_projection.sql`
45. `20261118031453_order_item_line_delivery_fee_constraint.sql`
46. `20261120094423_phase4_4_7_initial_cod_order_history.sql`
47. `20261120094438_phase4_4_8_safe_initial_cod_history_backfill.sql`
48. `20261120094627_stage_c_security_hardening_and_fk_indexes.sql`
49. `20261120095147_stage_c_security_invoker_wrappers.sql`
50. `20261120100431_stage_c_preserve_cod_definer_boundary.sql`
51. `20261120100803_stage_c_preserve_cod_definer_boundary.sql`
52. `20261120101305_stage_c_preserve_order_transition_definer_boundary.sql`
53. `20261120101956_stage_c_preserve_cancellation_definer_boundary.sql`
54. `20261121103107_stage_b_dual_mode_subscription_checkout.sql`
55. `20261121114334_order_level_delivery_fee_cod.sql`
56. `20261121122518_subscription_order_level_delivery_fee.sql`
57. `20261122121809_20261122160000_cod_only_subscription_checkout_guard.sql`
58. `20261122124200_security_definer_advisor_cleanup.sql`

59. `20261122170000_first_order_250ml_offer_foundation.sql`
60. `20261122173000_cod_first_order_offer_and_milk_stock_policy.sql`
61. `20261125100000_customer_feedback_milk_pricing_and_delivery_rules.sql`
62. `20261125110000_cod_final_catalogue_price_free_delivery.sql`
63. `20261125120000_free_delivery_cart_price_snapshot.sql`

### Newer migration notes — not yet approved for hosted apply

- #59 creates the disabled-by-default first-order 250 ml offer config, customer selection/claim tables, non-orderable gift SKUs and authenticated selection RPC.
- #60 modifies the authoritative COD transaction to add the selected 250 ml gift, enforce the first-100 cap transactionally, release claims for cancelled/failed orders, and skip physical inventory reservation for centrally supplied milk.
- #61 updates 14 vendor milk prices, zeroes extra delivery fee, changes Canteen Milk catalogue prices to ₹29/₹50, and changes delivery/cancellation schedule policy. Full SQL and function effects require preflight.
- #62 changes the COD transaction to snapshot the final catalogue customer price with zero additional delivery fee.
- #63 changes authenticated cart snapshot validation to require final customer price and zero delivery fee.
- The 2026-11-25 environment audit says #61–#63 are not recorded as applied in either hosted environment; #59–#60 have a separate Dev/Production history mismatch. Confirm exact source SQL, current hosted definitions and ledger states before applying or repairing anything.

## 3. Source-level seed audit

### Files found
- `supabase/migrations/20261105170122_phase4_seed.sql` — the only standalone seed-data SQL found in the repository tree; it is intentionally part of the ordered migration chain.
- `data/confirmed-product-catalogue.csv` — 16 confirmed non-milk catalogue rows.
- `20261110161353_phase2_csv_authoritative_pricing.sql` — later authoritative pricing migration.
- No `supabase/seed.sql` file exists at the audited branch.
- `scripts/` contains an image conversion utility, not a database seed runner.

### Seed contents and behavior
- Topsia service area and four pincodes are inserted.
- Morning and evening delivery slots are seeded; later migration `20261118024522` finalizes customer windows to 8–11 and 4–7.
- App settings, categories, products, 22 initial product variants, product-image mappings, vendors, vendor-product mappings, vendor prices, and inventory rows are seeded.
- Inventory is initialized to zero; this is correct and must remain zero until physical counts are verified.
- Seed uses deterministic IDs and `ON CONFLICT` upserts/do-nothing behavior for most reference rows.
- The 16 CSV-confirmed non-milk catalogue variants are represented in the seed. Milk variants begin with 500 ml and 1 L entries; later migrations must be relied on for subsequent catalogue/range evolution.
- Initial seed data includes legacy vendors `fresh-punjab` and `kolkata-centre`; migration 21 removes them only after checking commerce-history references.
- Initial evening seed slot is 5–9 PM; migration 42 updates the final customer windows. Verify the resulting rows after apply.
- The CSV includes per-row delivery components; later migrations convert the customer charge to the current once-per-order / once-per-generated-delivery behavior. Verify resulting totals and constraints after apply.

## 4. High-attention migrations and source findings

These are not automatic blockers, but require explicit validation during the controlled preflight and post-apply checks:

- **#7 pgtap extension:** test extension enablement is included in the production chain. Confirm extension availability/permissions and decide whether production should retain it.
- **#10 cart security hardening:** the word `TRUNCATE` occurs in a privilege `REVOKE`; this is not a data truncation statement. It revokes TRUNCATE privilege from API roles.
- **#21 vendor cleanup:** deletes vendor-price/vendor-product/vendor rows for two legacy IDs, guarded by checks against cart, order, subscription, and vendor-change references. It can intentionally abort if historical references exist.
- **#29–#41 inventory/COD operations:** introduces reservation, immutable movement history, cash collection/reconciliation, and physical stock ledger RPCs. Validate grants, RLS, function ownership, and zero-stock baseline.
- **#41 physical stock ledger:** the `DROP TABLE` signal is only `DROP TABLE IF EXISTS pg_temp.dby_receipt_lines` inside an RPC to clear its session-local temporary work table; it is not a permanent business-table drop.
- **#47 COD history correction:** performs a narrowly filtered delete of synthetic history rows from the prior broad backfill, retaining/recreating only events supported by order, idempotency, item, payment, and inventory-reservation evidence. It must be run against a clean/empty Production database as well as reviewed for behavior on any pre-existing data.
- **#50 and #51:** these two migration files have identical SQL content/blob SHA. The SQL is a repeatable privilege-boundary reinforcement (REVOKE/ALTER SECURITY DEFINER/GRANT/COMMENT); the duplicate is redundant but does not introduce a second distinct schema operation.
- **#54 subscription checkout:** has a guard that aborts if existing subscription activation markers are inconsistent; it modifies subscription checkout semantics and must be tested against the current app contract.
- **#55 COD order fee and #56 subscription fee:** dynamically retrieve and text-rewrite existing function definitions using exact source anchors. They intentionally abort if the expected prior function body differs. These are high-sensitivity migrations: the Dev function definitions and post-apply results must be checked before production apply.

## 5. Security review checklist

The chain includes multiple RLS policy revisions, grants/revokes, private helper functions, SECURITY DEFINER RPCs, and security-invoker wrappers. Do not blanket-remove SECURITY DEFINER: transactional order creation, inventory mutations, and other narrowly scoped RPCs may require it. For each exposed SECURITY DEFINER function, verify:
- explicit `auth.uid()` and ownership/role checks in the body;
- fixed empty or otherwise safe `search_path`;
- private implementation inaccessible to API roles;
- public wrapper execute grants restricted to the intended role;
- no accidental PUBLIC/anon execution;
- table RLS and grants agree with the intended client/staff access model.

Also verify the six known RLS-enabled/no-policy operational tables remain inaccessible to anon/authenticated and are accessed only through intended privileged server/RPC paths. Five have no API-role table grants; `payment_webhook_events` is service-role-only.

## 6. Production apply gates — current status

1. **Verified:** target project ref is Production `wjnzlacgihdihqnrbflx`, not Dev `xdtdryvccuflkrogvtdo`.
2. **Verified:** main contains 58 timestamped migration files; the original 56 migration files are unchanged. Latest main commit after PR #13: `082d5412d3f215de67d108f5877ced5585f1ae60`.
3. **Verified:** Production currently has zero migration entries and zero public base tables; there is no customer data to preserve. A backup is optional for this confirmed-empty initial deployment, not a technical gate.
4. **Completed:** Dev/source contract preflight inspected the dynamic function rewrites #55–#56, seed SQL/catalogue, RLS policies, table grants, and function privilege boundaries.
5. **Verified:** Production supports the `pgtap` extension (available version 1.3.3).
6. **Ready:** protected GitHub Actions workflow `.github/workflows/production-db-migrations.yml` links only to Production, rechecks that the target is empty, previews all pending migrations with `supabase db push --dry-run`, then applies using Supabase CLI. It stops on errors.
7. **Manual prerequisite:** add repository secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD`, then dispatch the workflow on `main` with the exact input `YES`.
8. **After apply:** confirm exactly 58 matching remote migration versions; verify schema, constraints, RLS, grants, advisors, seed rows, zero starting inventory, and COD/subscription quote/fee behavior.
9. Only after DB verification, correct Vercel Production `NEXT_PUBLIC_SUPABASE_URL` and matching publishable key to the Production project, verify required server-only secrets, redeploy, and run customer-facing smoke tests.

## 7. Current decision

**Production migration is explicitly authorized by the user but has not yet been executed.** The remaining user-operated step is to add the two GitHub Actions secrets and dispatch the guarded workflow with `YES`. Do not run migration SQL manually or use MCP `apply_migration` for the full chain, because it would create server-time migration versions instead of preserving the repository's exact timestamps.


## 8. Read-only controlled preflight addendum — 2026-11-22

**Source baseline:** repository `saif2345955/DairyBuy`, branch `main`, manifest commit `4bbf3ae06a6d6b0f16541ff3f9f377f623fe75fb`. This preflight addendum is historical; the latest main commit is recorded in Section 6. Production execution is now explicitly authorized and awaits the guarded CLI workflow's manual prerequisites.

### 8.1 Live project and ledger verification

- Development project `xdtdryvccuflkrogvtdo` (`Dairybuy-dev`) is `ACTIVE_HEALTHY`; live migration ledger contains exactly the 56 versions listed above.
- Production project `wjnzlacgihdihqnrbflx` (`Dairybuy-production`) is `ACTIVE_HEALTHY`; live migration ledger is empty.
- A direct read-only catalog check confirms Production has **0 public base tables**.
- Production has not been migrated or otherwise modified during this preflight.

### 8.2 Live seed-result verification on Development

| Entity | Live row count / state |
|---|---:|
| Products | 12 |
| Product variants | 22 |
| Vendors | 4 total; 4 approved and ordering-enabled |
| Vendor-product mappings | 7 active |
| Vendor-price history rows | 28 total |
| Current vendor-price rows | 14 |
| Inventory rows | 22 |
| Inventory rows with nonzero available/reserved/safety stock | 0 |
| Active service pincodes | 4 |
| Active delivery slots | 2 |
| App settings | 4 |

The initial seed's six vendor records have been reconciled by later migration effects to four currently approved/ordering-enabled vendors. All 22 inventory rows remain at zero for available, reserved, and safety stock. This is the safe launch baseline until physical counts are verified.

### 8.3 pgtap availability

- Development has `pgtap 1.3.3` installed.
- Production reports `pgtap` version `1.3.3` as available but not installed.
- Migration #7 explicitly installs the extension. Preserve that migration and install pgtap in Production as part of the ordered chain to maintain Development/Production parity; it does not expose a customer payment method.

### 8.4 RLS tables without policies — corrected count

The live Development security advisor reports **6** public tables with RLS enabled and no policies (INFO). These are deliberately backend-only tables, not missing customer-facing policies:

1. `public.cod_collection_adjustments`
2. `public.delivery_assignment_orders`
3. `public.delivery_cash_handover_adjustments`
4. `public.delivery_cash_handover_items`
5. `public.delivery_cash_handovers`
6. `public.payment_webhook_events`

Privilege inspection confirms the first five have no direct table grants to `anon`, `authenticated`, or `service_role`. `payment_webhook_events` has table privileges for `service_role` only; neither `anon` nor `authenticated` has table grants. Keep these tables policy-less only while their intended privileged access path and grants remain unchanged. Do not add permissive policies merely to silence the advisor.

### 8.5 SECURITY DEFINER / wrapper verification

Live Development catalog inventory reports 39 SECURITY DEFINER functions in schema `private` and 9 in `public`; none is executable by `anon`.

- The `private` schema is not in the repository's PostgREST exposed API schema list (`public`, `storage`, `graphql_public`). It is intentionally used by security-invoker public wrappers and RLS expressions.
- Migration #49 intentionally grants authenticated execution to selected private helper functions so security-invoker wrappers can call them. Do not blanket-revoke these grants without rewriting their wrappers.
- Direct execution of `private.create_cod_order(uuid,uuid,date,uuid,text)` is revoked from authenticated/service roles; the public `create_cod_order` RPC is executable by authenticated only.
- Initially five public SECURITY DEFINER RPCs were reported. Migration #58 safely converted `audit_inventory_reservations()` and `set_customer_default_address(uuid)` to SECURITY INVOKER; Dev catalog verification confirms both now run as invoker and remain executable only by authenticated. Their existing admin/owner and row-ownership RLS checks plus table grants provide the required access. Three transactional COD entry points (`create_cod_order`, `cancel_customer_cod_order`, `transition_one_time_cod_order`) intentionally remain SECURITY DEFINER because they cross the private transaction boundary; their private implementations validate identity, ownership/role, COD eligibility, and state transitions. Their public grants remain authenticated-only; anon is denied.
- The public API schema exposure setting must remain limited to the intended schemas and must not add `private` before launch.

### 8.6 Dynamic rewrite verification — migrations #55 and #56

Read-only inspection of the live Development function definitions confirms the post-migration logic expected by the two dynamic rewrite migrations:

- **#55 COD order fee:** maximum applicable line fee is accumulated once with `pg_catalog.greatest`; order total is recomputed as product subtotal plus the one order-level fee; the fee is allocated to a deterministic snapshot row; direct execution of the private implementation remains revoked while the authenticated public RPC remains callable.
- **#56 subscription fee:** expected fee logic is present in `private.build_subscription_quote`, `private.create_subscription_checkout`, and `private.generate_subscription_deliveries`; the quote, subscription/item snapshots, generated delivery, generated order, and order-item fee allocation have the intended order-level fee structure.
- Both migration source files were fetched from `main` and inspected. #55 blob SHA: `18d3dc5a674a94d4d82a5de6e110ede001e95fd3`; #56 blob SHA: `3b1977306401cb52106adac34da85701e62556ed`.
- Migrations #50 and #51 have the same blob SHA `34eca9c16dcff7a079be26d34583929461a3d207`. Keep both ledger versions in the exact chain; do not delete, squash, rename, or skip either.

### 8.7 COD-only launch restriction — BLOCKING GATE

The approved launch scope is **COD-only; no Razorpay or online payment processing**. Migration #54 introduced a dual-mode subscription checkout accepting `cod` and `prepaid`. Its prepaid branch creates a `pending_online` intent and `pending_payment` subscription without capturing funds. The original API and customer UI exposed that path.

A separate forward-only COD-only guard is now authored as migration #57 below. It rewrites the internal SECURITY DEFINER checkout implementation to reject every payment mode except `cod`, and independently replaces the public authenticated wrapper with a COD-only guard. This closes direct invocation of the private helper as well as calls through the public API. The customer UI and route are also changed to expose/accept COD only. The historical 56 migrations remain unchanged.

### 8.8 Advisor findings and separate launch hardening

- Security advisor after #58: 6 RLS-enabled/no-policy INFO findings (intentional backend-only tables); 3 authenticated SECURITY DEFINER WARN findings for the COD transaction wrappers that retain privileged execution by design; and 1 Auth warning because leaked-password protection is disabled. Enable leaked-password protection in Supabase Auth before public launch; this is a dashboard/Auth setting, not a migration in this chain.
- Performance advisor reports 70 unused indexes in Development. This is expected in a low-traffic/test database and is not a reason to remove indexes before launch. Reassess using production workload data after launch.
- The extension, RLS, function, and seed findings above were collected read-only; no schema, data, grants, or migration ledger were changed.

## 9. Final manifest decision

**Source manifest and read-only preflight are complete. The user has explicitly authorized Production migration; execution is pending GitHub Actions secrets/environment setup and the guarded CLI workflow.**

Remaining hard gates before the first Production write:

1. **Completed:** PR #12 and PR #13 verification passed. Development has 58 applied migrations; migration #57 COD guards and #58 SECURITY INVOKER cleanup are verified.
2. **Completed:** User explicitly authorized Production migration; latest read-only check confirms project ref `wjnzlacgihdihqnrbflx`, zero remote migrations, and zero public tables.
3. Add the two GitHub Actions repository secrets and run the protected Production database migration workflow with the explicit `YES` confirmation.
4. The workflow rechecks the empty target, previews all 58 migrations, and applies them through Supabase CLI in exact timestamp order. Stop on the first error; do not skip, squash, or manually mark versions applied.


## 10. COD-only launch guard — migration #57

**Migration:** `20261122121809_20261122160000_cod_only_subscription_checkout_guard.sql`

**Scope:** forward-only production launch restriction; no existing migration is edited.

- The migration retrieves the existing `private.create_subscription_checkout(...)` definition and replaces the exact dual-mode validation anchor with a COD-only validation guard. It aborts if the expected source anchor is missing, so it cannot silently apply to an unexpected function version.
- The private implementation remains SECURITY DEFINER with its pinned empty search_path and existing authorization, idempotency, quote validation, subscription creation, payment, and audit behavior. It now rejects any mode other than `cod` before writing.
- The public authenticated wrapper is independently replaced with a COD-only guard before delegating to the private implementation. Existing execute grants remain authenticated-only; anon and service_role remain denied.
- This explicitly protects direct authenticated invocation of the private helper, which remains callable by authenticated due to the legacy COD compatibility adapter.
- Customer UI now presents only “Pay per delivery (Cash on Delivery)”. API input validation rejects `prepaid` before calling Supabase. The COD route contract is preserved.
- API unit tests assert prepaid rejection before RPC invocation. Browser E2E removes the pending-prepaid journey and asserts the COD-only UI. CI database assertions now require zero pending-prepaid subscriptions.
- The database contract test asserts both the private implementation and public wrapper contain the COD-only guard.
- Migration #57 is appended after #56. The production chain is now 58 files (#1–#58); the original 56 source files remain unchanged.

### #57 verification status

- Source files authored on branch `cod-only-launch-guard-20261122` and merged to `main`.
- Database migration #57 is applied to Development. Supabase recorded ledger version `20261122121809` with migration name `20261122160000_cod_only_subscription_checkout_guard`; the source filename is aligned to that exact remote version/name pair.
- Development post-apply checks passed: private and public COD guards are present; authenticated public RPC execution is allowed; anon and service_role public RPC execution are denied; Dev ledger contains 57 entries.
- CI run `45020927786` passed all three jobs: Verify, Database RBAC, and Auth E2E (including the COD-only subscription browser journey and database assertions).
- Production migration remains pending until the guarded CLI workflow is configured and run against the verified empty Production project.


## 11. SECURITY DEFINER advisor cleanup — migration #58

**Migration:** `20261122124200_security_definer_advisor_cleanup.sql`

- Development advisor initially reported five authenticated-callable public SECURITY DEFINER functions.
- Source/catalog review found two functions did not require elevated owner privileges:
  - `public.audit_inventory_reservations()`: explicit authenticated admin/owner check; inventory, movement, and order reads already have authenticated SELECT grants with admin/owner RLS.
  - `public.set_customer_default_address(uuid)`: authenticated SELECT/UPDATE grants already exist; profiles and customer_addresses enforce customer ownership through RLS.
- Migration #58 changes only those two functions to SECURITY INVOKER. Existing authenticated grants remain; anon remains denied.
- Three transactional COD RPCs remain SECURITY DEFINER intentionally because they delegate into private transactional implementations and enforce auth/ownership/role checks. Do not change them without redesigning and re-testing the transaction boundary.
- Development ledger now contains 58 entries. Post-migration catalog checks: the two functions are SECURITY INVOKER; the three COD RPCs remain SECURITY DEFINER; anon cannot execute any of the five.
- Stage C pgTAP regression was updated to assert the two invoker boundaries and three intentional definer boundaries. CI must pass before merging this cleanup.

## 12. Production deployment procedure

- Production remains at zero migrations and zero public base tables.
- Do not apply source SQL through repeated MCP `apply_migration` calls for the entire chain: that API assigns server-time ledger versions, which would diverge from the repository's timestamped migration filenames.
- Use Supabase CLI `supabase db push --linked` from the exact merged `main` checkout after linking explicitly to project ref `wjnzlacgihdihqnrbflx`. CLI will apply the original filenames in lexical order and record their exact versions.
- For an unattended GitHub Actions run, repository secrets `SUPABASE_ACCESS_TOKEN` and `SUPABASE_DB_PASSWORD` must be configured; target project ref must be hard-coded to `wjnzlacgihdihqnrbflx` in the protected manual workflow. Do not use Dev's project ref or credentials.
- First run `supabase migration list --linked` and confirm remote has no versions. Then run `supabase db push --linked --dry-run` if supported by the installed CLI; inspect the full ordered plan. Only then run `supabase db push --linked --yes`.
- Stop immediately on any migration error. Do not skip or manually mark versions applied. After success, confirm exactly 58 matching remote migration versions with `supabase migration list`; separately count the resulting public tables with Supabase Dashboard or MCP `list_tables`, then run Production advisors and smoke tests.
- Auth leaked-password protection is a Dashboard-only manual action: Authentication → Settings → Password Security → enable leaked password protection. Verify signup/login afterwards.
