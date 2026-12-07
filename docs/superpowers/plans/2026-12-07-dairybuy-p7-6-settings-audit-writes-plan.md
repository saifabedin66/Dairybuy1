# Dairybuy P7.6 — Settings Writes & Atomic Audit Plan

**Branch:** `feat/p7-6-settings-audit-writes`  
**Base:** `main` after P7.5 merge `61231f95b5a909bff1aca20aee20754e98de1727`  
**Status:** planning and source review; no settings write implementation or hosted migration yet.

## 1. Confirmed repository facts

- P7.5 now limits `app_settings` SELECT to authenticated sessions passing `public.is_admin_or_owner()`; API-role direct INSERT/UPDATE/DELETE are revoked.
- The only inspected app consumer is `src/app/admin/settings/page.tsx`, which calls `requireAdmin()` and reads four allowlisted keys.
- `app_settings` rows have `key`, `value` (JSONB), `description`, `updated_by`, and `updated_at`.
- Existing stored keys are `currency_code`, `default_timezone`, `delivery_fee_paise`, and `min_milk_litres`.
- Runtime still uses constants: INR formatting, Asia/Kolkata date handling, zero delivery fee, and 0.5 L minimum milk volume. The database rows are not proven runtime authority.
- Existing audit foundation: `public.audit_logs` and `public.write_admin_audit_log(...)`, backed by `private.write_admin_audit_log(...)`. The private writer derives actor from `auth.uid()`, enforces Primary Admin, validates snapshots and recursively redacts credential-like fields.

## 2. Non-negotiable security design

1. Do not restore direct table write privileges or add client-side table mutations.
2. A narrow `SECURITY DEFINER` RPC must independently verify the single Primary Admin, use an empty/fixed search path, and accept only a fixed allowlist of setting keys and typed values.
3. The RPC must lock/read the target row, compare an expected `updated_at` version, update `value` + `updated_by` in the same transaction, and write the audit event before returning. A stale version returns a conflict; it must never silently overwrite another edit.
4. The update and audit insert must be atomic. Do not call the generic public audit endpoint as a separate client request. Reuse the existing private audit writer from inside the same database transaction (or insert through an equivalently narrow private helper).
5. Audit old/new snapshots contain only the changed allowlisted key and redacted primitive values. Include a short reason field only if the audit schema can safely represent it; otherwise extend the audit design deliberately rather than hiding it in arbitrary JSON.
6. No delete, arbitrary JSON patch, dynamic SQL, caller-supplied actor, caller-supplied table name, or service-role key in browser code.
7. UI and server action both call `requireAdmin()`; database authorization remains the final boundary.
8. High-impact changes require explicit confirmation and clear effective-time messaging. Rollback is a new audited change, never deletion of history.

## 3. Setting classification — no editability assumed

| Key | Current runtime authority | Initial P7.6 treatment |
|---|---|---|
| `currency_code` | INR hardcoded in display formatting | Read-only; changing currency affects all financial displays and exports |
| `default_timezone` | Asia/Kolkata hardcoded in date helpers and business-date reporting | Read-only; changing it changes business-day and cutoff semantics |
| `delivery_fee_paise` | Pricing currently derives delivery from line/vendor policy; shared constant is zero | Read-only until every checkout, cart, subscription, quote and order-snapshot path is audited and a source of truth is agreed |
| `min_milk_litres` | Pricing/cart helper currently enforces 0.5 L | Read-only until client/server validation, persisted carts, subscription quantities and DB constraints are reconciled |

No existing key is automatically approved for editing. Unknown keys remain hidden/read-only. Secrets, payment credentials, provider configuration and unrestricted feature flags are excluded.

## 4. Implementation sequence

### P7.6.0 — Complete source and database boundary audit
- Inspect all settings references and all `audit_logs` RLS/grants/policies.
- Verify the existing private audit helper's execute grants and transaction behavior.
- Trace every runtime consumer of delivery fees and minimum volume, including storefront cart, checkout, subscriptions, order snapshots and admin pricing.
- Produce a key-by-key impact matrix and migration compatibility review.

**Exit:** no unreviewed reader/writer, no ambiguous runtime authority, audit table policy verified.

### P7.6.1 — Typed database write boundary
- Add a fixed-key RPC with strict JSON type/range validation.
- Derive actor from `auth.uid()`; call the existing private Primary Admin audit helper inside the same transaction.
- Use `updated_at` optimistic concurrency; update `updated_by` and timestamp atomically.
- Revoke execution from PUBLIC/anon; grant only authenticated, with Primary Admin checked inside.
- Add pgTAP for unauthorized callers, unknown keys, wrong types, bounds, stale versions, unchanged values, successful writes, and exactly-one audit event.
- Add rollback tests proving audit failure also rolls back the setting update.

### P7.6.2 — Server action and minimal UI
- Use a typed server action with `requireAdmin()`; never expose direct table DML.
- Render controls only for keys explicitly approved after P7.6.0.
- Send expected version and reason; show conflict/reload state and a confirmation summary.
- Display stored-vs-effective status and when the change takes effect.
- Keep all other keys visibly read-only.

### P7.6.3 — Verification
- Lint, typecheck, unit tests, build, local Supabase migration/lint, pgTAP, auth E2E and mobile Admin smoke.
- Verify customers/anon cannot read restricted settings or invoke writes.
- Verify every successful mutation has one matching immutable audit event and every failed mutation has no partial side effect.
- Run full CI on the PR head; no merge until reviewed.

## 5. Explicit exclusions

No hosted development or production migration, production deployment, payment integration, secret editing, second Admin/staff role, arbitrary settings editor, or historical record mutation.

## 6. Owner decision required before enabling any control

Which of the four existing keys, if any, should become editable after the runtime-impact audit? Until explicitly approved, keep all four read-only. Recommended default: retain currency and timezone as fixed platform constants; consider delivery fee and minimum milk volume only after their full runtime paths are unified and regression-tested.

## 7. P7.6.0 source-audit findings (2026-12-07)

### Settings decision
The approved approach is to keep **all four current keys read-only**. No write RPC, edit form, or settings mutation is to be shipped for these keys in this phase.

| Key | Verified implementation evidence | Decision |
|---|---|---|
| `currency_code` | The settings catalog describes the row as reference-only; application formatting uses INR directly. | Read-only |
| `default_timezone` | Date helpers and the settings page use Asia/Kolkata directly. | Read-only |
| `delivery_fee_paise` | `pricing-service.ts` contains a zero legacy/default constant, but actual milk delivery fees are read from effective `vendor_prices`; cart/order/subscription snapshots and SQL RPCs preserve those calculated values. The setting row is not authoritative. | Read-only |
| `min_milk_litres` | The shared pricing helper uses 0.5 L; database-cart validation, subscription quote/checkout APIs and SQL quantity/pricing logic also encode 0.5 L assumptions. | Read-only |

### Audit-log boundary finding — unresolved and must be fixed before future writes
- The original Phase 4 RLS migration creates `audit_logs_insert_all` with `WITH CHECK (TRUE)`.
- The P0 audit migration installs a SECURITY DEFINER private writer that derives the actor from `auth.uid()`, verifies the Primary Admin, and redacts sensitive keys. Its public wrapper is SECURITY INVOKER.
- The P0 security regression verifies the wrapper/private writer grants and actor/redaction behavior, but does **not** assert that direct API-role INSERT/UPDATE/DELETE on `public.audit_logs` are denied.
- The sensitive-table grants migration does not include `public.audit_logs`.
- Therefore, do not assume audit history is immutable. Before any future settings-write RPC, add a dedicated hardening migration and pgTAP assertions that API roles cannot directly insert, update, delete, or truncate audit rows, while the guarded private writer still works. Verify the table owner's SECURITY DEFINER/RLS behavior in the local database; do not rely on an assumption about BYPASSRLS.

### Runtime trace details
- Cart validation reads effective vendor price rows and calculates line delivery components; the order/subscription migrations freeze those values into transactional snapshots.
- `pricing-service.ts` exposes `DELIVERY_FEE_PAISE = 0` as a default/legacy constant, but also calculates fees from the vendor-provided 500 ml/1 L delivery components.
- Minimum volume is enforced in shared pricing/cart validation and subscription quote/checkout request validation, with additional half-litre assumptions in SQL pricing and cart validation.
- Existing admin vendor pricing and delivery configuration modules are the operational controls; the generic app_settings values must not override them.

### P7.6.0 exit decision
- All four existing settings remain read-only; P7.6 must not add a settings mutation path for them.
- Keep P7.6 implementation work limited to closing the audit-log immutability gap and documenting the settings inventory. Any future editable setting must first have an explicitly approved business owner, runtime source of truth, effective-time semantics, and end-to-end regression coverage.
- No hosted/production migration or deployment is authorized.
