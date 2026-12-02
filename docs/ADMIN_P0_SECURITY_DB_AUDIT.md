# Dairybuy Admin P0 — Security and Database Readiness

Status: IN PROGRESS
Branch: feat/admin-p0-p8
Baseline main: a5e2a93b81fbf78b4bc8179577bf56fe5228c4f3
P0 scope: security, identity, migration reconciliation, audit foundation
Production writes: NOT AUTHORIZED / NOT PERFORMED

## 1. Verified baseline

### Repository and migrations
- GitHub main contains 71 SQL migration files.
- Supabase Dev ledger contains 67 migrations; latest version is 20261127145811 (customer_activity_events).
- Supabase Production ledger contains 70 migrations; latest version is 20261201114811.
- Dev uses migration version 20261127145811 for customer_activity_events, while the repository and Production use 20261127165343.
- Production contains historical version aliases for delivery cutoff and category-label migrations: 20261130173400 and 20261130173405. The repository files use 20261128090000 and 20261130210000 respectively.
- Repository migration 20261202120000_extend_first_order_250ml_offer_to_canteen.sql is not recorded in the Production ledger.
- Migration versions and schema effects must be reconciled before any push. Do not run db push or migration repair based only on counts or filenames.

### Admin identity
- Production Auth contains the verified primary identity Dairybuy@gmail.com, but its role is currently customer.
- Production has one admin-role assignment, and it does not belong to the primary identity.
- Production does not currently have an Auth identity for Jt3962282@gmail.com.
- Dev contains the primary identity with both owner and customer role rows.
- No recovery Auth identity should be created. Recovery email is a recovery contact only.
- Existing signup provisioning creates customer role by default; preserve that behavior.

### Authorization
- Current private.is_admin_or_owner() grants privileges to any owner or admin role.
- Current user_roles RLS policies permit admins to assign admin/customer roles to other users; authenticated table grants include INSERT, UPDATE and DELETE.
- This is broader than the approved single-Super-Admin model.
- Existing Admin Server Actions repeatedly query user_roles and use the TypeScript isAdminOrOwner helper. A common server-side guard is a later P1 deliverable; P0 must align the underlying identity and database boundary first.

### SECURITY DEFINER and RLS
- Production Advisor reports three authenticated-executable SECURITY DEFINER public COD RPC wrappers: create_cod_order, cancel_customer_cod_order and transition_one_time_cod_order.
- Their private implementations are intentionally not executable by API roles and contain identity/ownership checks. Preserve the documented boundary; do not blindly convert these wrappers to SECURITY INVOKER.
- Nine tables are RLS-enabled with no policies: COD adjustments, delivery assignment links, cash handover tables, first-order offer tables and payment_webhook_events.
- Read-only privilege inspection showed those tables are granted to service_role only; anon/authenticated have no direct table grants. This is an intentional RPC/service-only pattern unless a future reviewed requirement proves otherwise.
- audit_logs exists and eight private operational functions write audit records. Existing audit_logs has one row. There is no generic Admin audit writer yet for upcoming catalogue/settings modules.

### Auth configuration
- Supabase leaked-password protection is disabled in both Dev and Production.
- The available connected Supabase tools do not expose an Auth security-settings update action. This setting must be enabled through the Supabase Dashboard and verified; do not claim it has been changed.
- Password is client-managed. Never create or request the Admin password.
- Recovery email is not a second Auth login. Supabase password reset for the primary identity continues to target its verified primary email; the recovery contact needs a separately documented human-controlled recovery procedure.

### Existing release workflows
- Several production migration workflows contain stale migration-count/version assumptions.
- production-db-migrations.yml still expects an empty database and 68 files.
- production-incremental-db-migrations.yml expects 68 exact versions.
- reconcile-production-migration-history.yml has a fixed old alias list and 68-file assertion.
- production-apply-pending-migrations.yml has mismatched confirmation text and stale assumptions (69 local / 67 remote / two pending) that do not match the current 71/70 state.
- These workflows must not be dispatched until a new reviewed parity procedure replaces the stale assumptions. No production migration workflow was run.

## 2. P0 implementation sequence

1. Keep the current long-lived feature branch and add phase CI on pushes to that branch.
2. Add a repeatable migration-ledger comparison/check that reports exact version drift without modifying either database.
3. Reconcile the customer_activity_events Dev migration version by verifying the actual schema/effects before any ledger repair.
4. Add a reviewed migration that promotes only the confirmed, email-verified primary identity to the single admin role; safely demote other legacy privileged role assignments to customer while preserving customer accounts.
5. Enforce a single admin-role assignment at the database level and remove authenticated client-side role-table write privileges. Keep signup default role as customer.
6. Align private.is_admin_or_owner(), private.is_staff(), private.has_staff_permission(), is_owner() and application role helpers with the single primary Admin contract. Preserve legacy enum labels only for data compatibility.
7. Add pgTAP coverage for primary Admin, customer, anonymous, legacy owner/manager roles, second-admin prevention, role-table DML denial, SECURITY DEFINER boundaries and service-only RLS tables.
8. Add a reusable, redacting Admin audit writer that derives actor identity from auth.uid(), validates event fields and writes to the existing audit_logs table; do not accept a caller-supplied actor ID.
9. Record the manual Supabase Auth setting steps for leaked-password protection and recovery. Keep production changes separately gated.
10. Run full CI, inspect the diff, and record any remaining manual blockers.

## 3. P0 acceptance criteria

- Exactly one effective Admin identity: the confirmed primary email.
- Recovery email is not provisioned as an Auth user or privileged role.
- New signups remain customer-only.
- Authenticated clients cannot insert/update/delete user_roles.
- Customer and legacy roles cannot pass Admin authorization.
- Private transactional COD implementation functions remain inaccessible directly to API roles.
- Service-only RLS tables remain inaccessible to anon/authenticated clients.
- Admin audit writes derive the actor from auth.uid() and redact sensitive keys.
- Dev and Production migration drift is documented with exact version/body/schema evidence; no blind migration repair.
- P0 CI and pgTAP tests pass.
- Supabase Dashboard manual password-security action is completed and independently verified before P0 is marked fully closed.
