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
- Dev records customer_activity_events as version 20261127145811, while the repository and Production record it as 20261127165343. The actual Dev and Production table columns, indexes, RLS policies and Realtime publication membership were inspected and match. This is a historical ledger-version mismatch, not an observed schema mismatch.
- Production contains delivery-cutoff and category-label changes under historical versions 20261130173400 and 20261130173405; the repository files are 20261128090000_correct_customer_delivery_order_cutoffs.sql and 20261130210000_correct_storefront_category_labels.sql. Dev has no ledger rows for these. Dev's active delivery slots already match the approved 08:00–11:00 / 17:00–21:00 windows and 07:00 / 16:00 cutoffs, but its category data is stale (Milk is still labelled Fresh Milk and Firni is absent).
- Production records 20261201114811 as 20261201174500_align_subscription_cancellation_deadline. Its function logic allows cancellation through the stated deadline and blocks only after it. Dev's function currently blocks at the exact deadline (>=), so Dev is behind on this behavior.
- Repository migration 20261202120000_extend_first_order_250ml_offer_to_canteen.sql is not recorded in either database. The complimentary Canteen 250 ml variant is absent in both Dev and Production. This remains a pending repo migration; inspect its function anchors and product/vendor prerequisites before applying it.
- No migration repair, remote db push, or production migration was run during this audit. Reconcile using exact SQL/schema evidence and the approved migration workflow; never repair history based only on counts or filenames.

### Additional verified database findings
- Production Auth has a verified Dairybuy@gmail.com identity, but its current role is customer. The existing Admin role assignment belongs to a different legacy identity. The P0 migration promotes only the confirmed primary email and demotes other legacy owner/admin role rows to customer, preserving access as ordinary customer accounts.
- Production user_roles currently grants authenticated INSERT, UPDATE and DELETE and has three corresponding management policies. P0 removes those write policies and table privileges; authenticated users retain only RLS-filtered SELECT access.
- Production's audit_logs table already exists with Admin-only SELECT policy. Its user_id is nullable, action/table_name are varchar fields, and old/new snapshots are JSONB; the P0 audit writer validates lengths, derives actor from auth.uid(), and redacts credential-like JSON keys.
- Existing public helper RPCs (is_admin_or_owner, is_owner, is_staff, has_staff_permission) are executable by anon as boolean-returning wrappers. They do not mutate state; the private SECURITY DEFINER implementations perform the actual identity check. The P0 change keeps the public wrappers compatible.
- The P0 public audit RPC is SECURITY INVOKER and delegates to a private SECURITY DEFINER writer. The private writer independently verifies auth.uid() against the confirmed primary Admin identity. Authenticated users cannot execute the redactor directly.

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
- Read-only privilege inspection showed anon/authenticated have no direct table grants. service_role has direct grants on the first-order offer tables and payment_webhook_events; other operational tables are accessed through their reviewed private/RPC paths rather than direct API-role grants. These are intentional API-inaccessible patterns unless a future reviewed requirement proves otherwise.
- audit_logs exists and eight private operational functions write audit records. Existing audit_logs has one row. There is no generic Admin audit writer yet for upcoming catalogue/settings modules.

### Auth configuration
- Supabase leaked-password protection is disabled in both Dev and Production.
- Both projects belong to the Dairybuy Supabase organization, which is currently on the Free plan. Supabase documents leaked-password protection as Pro Plan and above; this is therefore a plan-level blocker, not merely an unclicked Dashboard toggle.
- The connected Supabase tools do not expose an Auth security-settings update action. If the organization upgrades to Pro or above, enable the setting in each project's Auth password-security settings and verify it. Until then, record the warning as an accepted plan limitation; do not claim it has been changed.
- Password is client-managed. Never create or request the Admin password.
- Recovery email is not a second Auth login. Supabase password reset for the primary identity continues to target its verified primary email; the recovery contact needs a separately documented human-controlled recovery procedure.

### Existing release workflows
- Several production migration workflows contain stale migration-count/version assumptions.
- production-db-migrations.yml still expects an empty database and 68 files.
- production-incremental-db-migrations.yml expects 68 exact versions.
- reconcile-production-migration-history.yml has a fixed old alias list and 68-file assertion.
- production-apply-pending-migrations.yml has mismatched confirmation text and stale assumptions (69 local / 67 remote / two pending) that do not match the current 71/70 state.
- These workflows must not be dispatched until a new reviewed parity procedure replaces the stale assumptions. No production migration workflow was run.

### Current Security Advisor snapshot (read-only)
- Both Dev and Production currently report leaked-password protection disabled (warning).
- Both report three authenticated-executable public SECURITY DEFINER COD RPC wrappers: create_cod_order, cancel_customer_cod_order and transition_one_time_cod_order. These are intentional guarded entry points for atomic order creation, cancellation and fulfillment; their private implementations enforce identity, ownership and transactional rules. Do not blindly revoke or convert them.
- Both report nine RLS-enabled/no-policy tables. The nine tables were inspected: anon/authenticated have no direct table grants. Some have explicit service_role grants; others rely on private/RPC paths. This is an intentional API-inaccessible pattern, not an unprotected customer table.
- The current issue list does not report unindexed foreign-key warnings. Informational unused-index findings remain; do not drop indexes without workload evidence.
- P0 audit RPC design uses a SECURITY INVOKER public wrapper and a private SECURITY DEFINER writer with an independent auth.uid() + primary-Admin check. The authenticated role can execute the guarded private function; the internal redactor remains inaccessible. Confirm `private` is not included in exposed PostgREST schemas during P0 verification.

### Test-driven corrections made during P0
- The first full regression run exposed a stale Phase 4 test assumption: anonymous callers cannot traverse the private schema through the SECURITY INVOKER helper. The test now asserts the intended `42501` denial rather than expecting a boolean result.
- Existing SQL cart and order tests used arbitrary synthetic Admin emails. Those fixtures now use the approved primary identity so the database's single-Admin email check is exercised.
- Added an explicit regression proving a legacy owner role cannot transition orders.
- Updated the RLS policy-count regression to expect 42 non-inventory write policies after the three user_roles write policies are removed. Inventory intentionally has only the `inventory_read_admin` SELECT policy; writes are guarded RPC-only, not direct table policies.
- Updated customer-isolation fixture selection to exclude the Admin role rather than a legacy owner role.
- Updated the full COD browser journey's disposable local Admin fixture to use the primary identity; it never uses a production account or password.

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
