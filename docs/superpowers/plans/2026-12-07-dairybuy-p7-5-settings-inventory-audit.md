# P7.5 Settings Inventory — Audit Notes

**Repository:** `saifabedin66/Dairybuy1`  
**Audit target:** Supabase project `Dairybuy-dev` (`xdtdryvccuflkrogvtdo`)  
**Audit date:** 2026-12-07  
**Scope:** Read-only inspection only. No SQL writes, migrations, or production access.

## Live database inventory

The development database currently contains exactly four rows in `public.app_settings`:

| Key | Stored value | JSON type | Intended owner | Runtime status |
|---|---:|---|---|---|
| `currency_code` | `INR` | string | Platform | Report formatting currently uses INR directly in application code; not proven to read this row |
| `default_timezone` | `Asia/Kolkata` | string | Platform | Date helper uses Asia/Kolkata directly in application code; not proven to read this row |
| `delivery_fee_paise` | `0` | number | Pricing | Pricing service defines zero delivery fee in code; this row is not established as runtime authority |
| `min_milk_litres` | `0.5` | number | Storefront/cart | Pricing service defines 0.5 L in code; this row is not established as runtime authority |

The inventory page deliberately labels these as **stored values / reference only**. It does not claim they are effective runtime settings.

## Table shape and authorization

The generated database type and live table metadata agree on these columns:

- `key` (primary key)
- `value` (JSONB)
- `description`
- `updated_by` (nullable FK to `auth.users`)
- `updated_at` (default `now()`)

Live development database inspection found:

- RLS is enabled; FORCE RLS is not enabled.
- `app_settings_read_all` is a SELECT policy for `public` with `USING (true)`.
- INSERT, UPDATE and DELETE policies target `authenticated` and require `is_admin_or_owner()`.
- Table-level privileges for anon/authenticated include SELECT/INSERT/UPDATE, but RLS policies still govern row access. Anonymous reads are currently allowed by the public SELECT policy.
- No application-defined database function source mentioning `app_settings` was found. The only triggers attached to the table are the foreign-key constraint triggers for `updated_by`.

**Security follow-up:** The broad public SELECT policy means any future key added to this table is also publicly readable unless the policy or data model changes. The P7.5 UI avoids that exposure by querying only the four reviewed keys, but this does not fix the table-wide policy. Review a least-privilege read model before introducing any sensitive or internal setting keys. Do not place secrets in `app_settings`.

## Application source findings

- `src/lib/services/pricing-service.ts` defines `DELIVERY_FEE_PAISE = 0` and `MIN_MILK_LITRES = 0.5`.
- `src/lib/services/kolkata-date.ts` hardcodes `Asia/Kolkata`.
- The Admin reporting UI formats INR directly.
- The Admin Settings page is nested under the existing `/admin` layout and reuses `requireAdmin()`.
- The new page selects only the four allowlisted keys, renders only type-validated primitive values, and never renders unknown keys or arbitrary JSON.
- There are no input controls, Server Actions, mutation routes, or write calls in the Settings page.

**Search limitation:** The connected GitHub code-search endpoint returned no indexed matches for `app_settings` and related identifiers. Therefore this audit does not claim a fully exhaustive repository-wide reference scan of every application file. Before P7.5 is marked fully closed, confirm the complete source reference scan in a local/CI checkout or restore GitHub code-search indexing. The UI is intentionally conservative while that check remains open.

## P7.5 deliverable status

- [x] Live dev database keys and types inventoried.
- [x] Known owners, descriptions and runtime caveats documented.
- [x] Read-only Admin Settings page added with strict key allowlist.
- [x] Existing Admin authorization reused.
- [x] Unknown keys and invalid values suppressed.
- [x] No settings write capability introduced.
- [ ] Exhaustive repository-wide reader/writer scan still requires a working full-text source search.
- [ ] Review/remediate broad public SELECT policy in a separately reviewed database security change.

## Explicit exclusions

No production database was queried or changed. No hosted migration, production deployment, settings mutation, payment configuration, or secret value was accessed. P7.6 write/audit workflow remains separate.
