# Phase A — Supabase environment parity audit

Date: 2026-12-09  
Repository: `saifabedin66/Dairybuy1`  
Audited source commit: `929c8cad788426859586cd6d3692d67d75135b48`  
Projects: Dev `xdtdryvccuflkrogvtdo`; Production `wjnzlacgihdihqnrbflx`

## Scope and safety

Read-only comparison of migration ledgers, public table/column inventories, function signatures, RLS policies, and the first-order 250 ml order-item constraint. No migration was applied, no production data was modified, and no deployment was performed.

## Findings

### Migration ledger

| Source | Recorded migrations |
| --- | ---: |
| Repository `supabase/migrations` | 115 |
| Dev | 67 |
| Production | 112 |

- Dev has one ledger version not present in the current repository: `20261127145811 customer_activity_events`. The repository and Production use `20261127165343_customer_activity_events.sql`. Treat this as a version/ledger reconciliation item, not proof that the schema is absent.
- Production has one recorded migration version not present in the repository: `20261209105705 allow_first_order_250ml_gift_order_snapshot`. The repository contains the same-named migration at `20261209160000`.
- Four repository migrations are not recorded in Production: `20261209100000_allow_shared_customer_contact_phones.sql`, `20261209120000_admin_customer_profile_operations.sql`, `20261209140000_admin_customer_address_operations.sql`, and the differently versioned 250 ml snapshot migration above. Their SQL must be reviewed and their live effects verified before any release decision.
- Production contains 45 later migrations that Dev has not recorded. They are present in the repository and include Primary Admin, COD, inventory, wallet/refund and reporting work. Do not blindly replay or mark these as applied.

### Schema inventory

| Metric | Dev | Production |
| --- | ---: | ---: |
| Public base tables | 48 | 54 |
| Public columns | 475 | 531 |
| Public/private function signatures | 85 | 138 |
| Public RLS policies | 94 | 94 |
| Public tables with RLS disabled | 0 | 0 |

- All Dev public columns also exist in Production. Production has 56 additional columns, largely associated with six tables absent from Dev: `customer_wallet_accounts`, `customer_wallet_transactions`, `subscription_day_allocations`, `subscription_package_cash_collections`, `subscription_refund_request_days`, and `subscription_refund_requests`. Production also has `orders.wallet_applied_paise`, `subscriptions.billing_model`, and `delivery_cash_handovers.request_fingerprint`.
- Production has 53 additional function signatures. These include wallet/refund workflows, Primary Admin COD/dispatch operations, inventory reservation visibility and P7 reporting functions. Do not attempt to recreate them from the live database; use the checked-in migrations as the source and test the full chain.
- Equal policy counts do not mean equivalent security. There are seven policy-definition differences:
  - Dev still has broad `app_settings` policies (`app_settings_read_all` for `public`, plus separate insert/update/delete policies); Production has `app_settings_select_primary_admin` restricted to authenticated Admin/Owner.
  - Dev's `user_roles` policy definitions differ from Production's Primary Admin boundary.
  - Production has six wallet/refund-related SELECT policies for the six Production-only tables; Dev has no corresponding tables/policies.
- RLS is enabled on all reviewed public tables in both environments. Policy definitions and grants still require a complete security diff before Dev can be declared aligned.

### First-order 250 ml gift snapshot

- Production's `chk_order_items_quantity_litres` constraint explicitly allows exactly 0.25 L only for the three fixed gift SKUs with quantity 1, while preserving regular 0.5–10 L half-litre increments.
- Dev's constraint still allows only NULL or regular 0.5–10 L half-litre increments. It does not include the gift exception.
- Production's migration ledger records the equivalent-named migration under version `20261209105705`, while the repository file is versioned `20261209160000`. Verify the exact SQL/content and ledger history; do not apply a second copy blindly.

## Remediation sequence

1. Complete policy/grant/function-definition comparison, including the exact `user_roles` and `app_settings` security boundaries.
2. Validate the checked-in migration chain from a clean disposable Supabase database (the existing CI migration-chain validation is green on the audited main commit).
3. Reconcile the customer-activity version drift and the 250 ml gift migration version drift without rewriting historical migration records until their effects are proven identical.
4. Catch Dev up using the reviewed repository migrations in dependency order, with a post-migration schema, RLS, grants, function and regression-test comparison.
5. Re-run CI and Dev E2E/security tests. Only after Dev is verified should the Admin UI implementation phases proceed.
6. Production migrations, live settings, and deployment remain separately gated and are not included in this audit authorization.

## Explicit non-actions

- No blind `db push`, no `migration repair`, no direct schema edits.
- No production migration or deployment.
- No merge of stale/overlapping PRs #17 or #33.
